// ---------- BASE DE DONNÉES LOCALE (IndexedDB) ----------
let db;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("supermarche", 1);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains("sku"))
        d.createObjectStore("sku", { keyPath: "id" });
      if (!d.objectStoreNames.contains("stock"))
        d.createObjectStore("stock", { keyPath: "key" });
      if (!d.objectStoreNames.contains("vente"))
        d.createObjectStore("vente", { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = e => { db = e.target.result; resolve(); };
    req.onerror = reject;
  });
}

function tx(store, mode = "readonly") {
  return db.transaction(store, mode).objectStore(store);
}

function dbGetAll(store) {
  return new Promise((res, rej) => {
    const req = tx(store).getAll();
    req.onsuccess = () => res(req.result);
    req.onerror = rej;
  });
}

function dbPut(store, data) {
  return new Promise((res, rej) => {
    const req = tx(store, "readwrite").put(data);
    req.onsuccess = () => res();
    req.onerror = rej;
  });
}

function dbDelete(store, key) {
  return new Promise((res, rej) => {
    const req = tx(store, "readwrite").delete(key);
    req.onsuccess = () => res();
    req.onerror = rej;
  });
}

// ---------- NAVIGATION ONGLETS ----------
document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
    refreshAll();
  });
});

// ---------- REFRESH GLOBAL ----------
async function refreshAll() {
  await refreshDashboard();
  await refreshSKUList();
  await refreshStockList();
  await refreshAlerts();
  await fillSelects();
}

// ---------- DASHBOARD ----------
async function refreshDashboard() {
  const skus = await dbGetAll("sku");
  const stocks = await dbGetAll("stock");
  const ventes = await dbGetAll("vente");

  document.getElementById("kpi-sku").textContent = skus.length;
  document.getElementById("kpi-stock").textContent =
    stocks.reduce((s, x) => s + x.quantite, 0);
  document.getElementById("kpi-ventes").textContent =
    ventes.reduce((s, x) => s + x.quantite, 0);

  // Top 5
  const map = {};
  ventes.forEach(v => {
    map[v.sku_id] = (map[v.sku_id] || 0) + v.quantite;
  });
  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = sorted[0]?.[1] || 1;

  const html = sorted.length
    ? sorted.map(([id, qte]) => `
        <div class="bar-row">
          <div class="bar-label">${id}</div>
          <div class="bar-fill"><div style="width:${(qte/max)*100}%"></div></div>
          <div class="bar-value">${qte}</div>
        </div>`).join("")
    : `<div class="empty">Aucune vente enregistrée</div>`;

  document.getElementById("top-sku").innerHTML = html;
}

// ---------- SKU ----------
document.getElementById("form-sku").addEventListener("submit", async e => {
  e.preventDefault();
  const id = document.getElementById("sku-id").value.trim().toUpperCase();
  if (!id) return;
  await dbPut("sku", {
    id,
    nom: document.getElementById("sku-nom").value.trim(),
    categorie: document.getElementById("sku-categorie").value.trim(),
    securite: parseInt(document.getElementById("sku-securite").value) || 10
  });
  e.target.reset();
  document.getElementById("sku-securite").value = 10;
  refreshAll();
});

async function refreshSKUList() {
  const skus = await dbGetAll("sku");
  const el = document.getElementById("liste-sku");
  if (!skus.length) {
    el.innerHTML = `<div class="empty">Aucun SKU</div>`;
    return;
  }
  el.innerHTML = skus.map(s => `
    <div class="item">
      <div>
        <strong>${s.id}</strong><br>
        <small>${s.nom} — ${s.categorie || "—"}</small>
      </div>
      <button onclick="supprimerSKU('${s.id}')" style="background:#dc2626;color:white;border:none;padding:6px 10px;border-radius:6px;">🗑️</button>
    </div>
  `).join("");
}

async function supprimerSKU(id) {
  if (!confirm("Supprimer ce SKU ?")) return;
  await dbDelete("sku", id);
  const stocks = await dbGetAll("stock");
  for (const s of stocks) {
    if (s.sku_id === id) await dbDelete("stock", s.key);
  }
  refreshAll();
}

// ---------- STOCK ----------
document.getElementById("form-stock").addEventListener("submit", async e => {
  e.preventDefault();
  const sku_id = document.getElementById("stock-sku").value;
  const magasin = document.getElementById("stock-magasin").value.trim();
  const quantite = parseInt(document.getElementById("stock-qte").value);
  if (!sku_id || !magasin || isNaN(quantite)) return;
  await dbPut("stock", {
    key: `${sku_id}__${magasin}`,
    sku_id, magasin, quantite
  });
  e.target.reset();
  refreshAll();
});

async function refreshStockList() {
  const stocks = await dbGetAll("stock");
  const skus = await dbGetAll("sku");
  const map = Object.fromEntries(skus.map(s => [s.id, s]));
  const el = document.getElementById("liste-stock");
  if (!stocks.length) {
    el.innerHTML = `<div class="empty">Aucun stock enregistré</div>`;
    return;
  }
  el.innerHTML = stocks.map(s => {
    const sku = map[s.sku_id];
    const alerte = sku && s.quantite <= sku.securite;
    return `
      <div class="item ${alerte ? "alerte" : "ok"}">
        <div>
          <strong>${s.sku_id}</strong> — ${s.magasin}<br>
          <small>Stock : ${s.quantite} unités</small>
        </div>
      </div>`;
  }).join("");
}

// ---------- VENTES ----------
document.getElementById("form-vente").addEventListener("submit", async e => {
  e.preventDefault();
  const sku_id = document.getElementById("vente-sku").value;
  const magasin = document.getElementById("vente-magasin").value.trim();
  const quantite = parseInt(document.getElementById("vente-qte").value);
  if (!sku_id || !magasin || isNaN(quantite)) return;

  // Enregistrer vente
  await dbPut("vente", {
    sku_id, magasin, quantite, date: new Date().toISOString()
  });

  // Décrémenter stock
  const key = `${sku_id}__${magasin}`;
  const stocks = await dbGetAll("stock");
  const current = stocks.find(s => s.key === key);
  if (current) {
    await dbPut("stock", { ...current, quantite: Math.max(0, current.quantite - quantite) });
  }

  e.target.reset();
  refreshAll();
});

// ---------- ALERTES ----------
async function refreshAlerts() {
  const stocks = await dbGetAll("stock");
  const skus = await dbGetAll("sku");
  const map = Object.fromEntries(skus.map(s => [s.id, s]));
  const el = document.getElementById("liste-alertes");
  const alertes = stocks.filter(s => {
    const sku = map[s.sku_id];
    return sku && s.quantite <= sku.securite;
  });
  if (!alertes.length) {
    el.innerHTML = `<div class="empty">✅ Aucune alerte</div>`;
    return;
  }
  el.innerHTML = alertes.map(s => {
    const sku = map[s.sku_id];
    return `
      <div class="item alerte">
        <div>
          <strong>${s.sku_id}</strong> — ${s.magasin}<br>
          <small>Stock : ${s.quantite} / Seuil : ${sku.securite}</small>
        </div>
      </div>`;
  }).join("");
}

// ---------- SÉLECTEURS ----------
async function fillSelects() {
  const skus = await dbGetAll("sku");
  const opts = skus.map(s => `<option value="${s.id}">${s.id} — ${s.nom}</option>`).join("");
  ["stock-sku", "vente-sku"].forEach(id => {
    const el = document.getElementById(id);
    const val = el.value;
    el.innerHTML = `<option value="">-- Choisir --</option>` + opts;
    if (val) el.value = val;
  });
}

// ---------- INIT ----------
openDB().then(() => {
  refreshAll();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js");
  }
});
