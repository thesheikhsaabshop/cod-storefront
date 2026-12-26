const SHIPPING_BY_CITY = {
  Lahore: 150,
  Default: 250,
};

let products = [];
let selectedProduct = null;

const catalogEl = document.getElementById("catalog");
const checkoutCard = document.getElementById("checkout-card");
const summaryEl = document.getElementById("selected-summary");
const formEl = document.getElementById("cod-form");
const cityEl = document.getElementById("city-select");
const qtyEl = document.getElementById("qty-input");
const statusEl = document.getElementById("order-status");
const submitBtn = document.getElementById("submit-btn");

function formatPKR(amount) {
  return `Rs. ${Number(amount).toLocaleString("en-PK")}`;
}

function updateTotals() {
  if (!selectedProduct) return;
  const qty = Math.max(1, Number(qtyEl.value) || 1);
  const city = cityEl.value;
  const shipping = SHIPPING_BY_CITY[city] ?? SHIPPING_BY_CITY.Default;
  const subtotal = selectedProduct.price_pkr * qty;
  const total = subtotal + shipping;

  document.getElementById("subtotal-text").textContent = formatPKR(subtotal);
  document.getElementById("shipping-text").textContent = formatPKR(shipping);
  document.getElementById("total-text").textContent = formatPKR(total);
}

function selectProduct(product) {
  selectedProduct = product;
  checkoutCard.classList.remove("hidden");
  summaryEl.textContent = `${product.title} (${product.sku}) — ${formatPKR(product.price_pkr)} each`;
  qtyEl.value = 1;
  updateTotals();
  checkoutCard.scrollIntoView({ behavior: "smooth" });
}

async function loadProducts() {
  const res = await fetch("./data/products.json", { cache: "no-store" });
  products = await res.json();

  catalogEl.innerHTML = products
    .map((p, idx) => {
      const img = p.images?.[0] || "";
      return `
        <article class="card">
          ${img ? `<img src="${img}" alt="${p.title}" loading="lazy" />` : ""}
          <h3>${p.title}</h3>
          <p class="muted">${p.specs || ""}</p>
          <div class="price">${formatPKR(p.price_pkr)}</div>
          <button type="button" data-idx="${idx}">Order on COD</button>
        </article>
      `;
    })
    .join("");

  catalogEl.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => selectProduct(products[Number(btn.dataset.idx)]));
  });

  if (products.length > 0) {
    selectProduct(products[0]);
  }
}

cityEl.addEventListener("change", updateTotals);
qtyEl.addEventListener("input", updateTotals);

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selectedProduct) return;

  const data = Object.fromEntries(new FormData(formEl).entries());
  const cleanPhone = data.phone.replace(/\s+/g, "");
  if (!/^03\d{9}$/.test(cleanPhone)) {
    statusEl.textContent = "Enter a valid Pakistani mobile number (03XXXXXXXXX).";
    return;
  }

  const qty = Math.max(1, Number(data.qty) || 1);
  const shipping = SHIPPING_BY_CITY[data.city] ?? SHIPPING_BY_CITY.Default;
  const payload = {
    payment_method: "COD",
    product_id: selectedProduct.id,
    sku: selectedProduct.sku,
    title: selectedProduct.title,
    unit_price_pkr: selectedProduct.price_pkr,
    qty,
    shipping_pkr: shipping,
    total_pkr: selectedProduct.price_pkr * qty + shipping,
    customer_name: data.customer_name.trim(),
    phone: cleanPhone,
    city: data.city,
    address: data.address.trim(),
  };

  submitBtn.disabled = true;
  statusEl.textContent = "Submitting COD order...";

  try {
    const res = await fetch("/.netlify/functions/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Order failed");

    statusEl.textContent = `Order placed! Reference: ${result.order_id || "PENDING"}`;
    formEl.reset();
    qtyEl.value = 1;
    updateTotals();
  } catch (err) {
    statusEl.textContent = `Could not submit order (${err.message}). Backend function not wired yet.`;
  } finally {
    submitBtn.disabled = false;
  }
});

loadProducts().catch(() => {
  catalogEl.innerHTML = `<p class="card">Failed to load products.</p>`;
});
