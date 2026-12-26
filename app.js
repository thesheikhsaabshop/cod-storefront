const STORE_WA_NUMBER = "923704678308"; // e.g. 923001234567
const waConfirmBox = document.getElementById("wa-confirm-box");
const waConfirmBtn = document.getElementById("wa-confirm-btn");

const ORIGINAL_SHIPPING_BY_CITY = {
  Lahore: 150,
  Default: 250,
};

const FREE_DELIVERY = true;

let products = [];
let selectedProduct = null;

const catalogEl = document.getElementById("catalog");
const checkoutCard = document.getElementById("checkout-card");
const summaryEl = document.getElementById("selected-summary");
const formEl = document.getElementById("cod-form");
const phoneSuffixEl = document.getElementById("phone-suffix-input");
const cityEl = document.getElementById("city-select");
const qtyEl = document.getElementById("qty-input");
const statusEl = document.getElementById("order-status");
const submitBtn = document.getElementById("submit-btn");

function showFatalError(message) {
  if (catalogEl) {
    catalogEl.innerHTML = `<div class="card"><h3>Storefront failed to load</h3><p class="muted">${message}</p></div>`;
  }
}

function formatPKR(amount) {
  return `Rs. ${Number(amount || 0).toLocaleString("en-PK")}`;
}

function sanitizePhoneSuffix(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("923") && digits.length >= 12) {
    digits = digits.slice(3);
  } else if (digits.startsWith("03") && digits.length >= 11) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 9);
}

function getFullPhone() {
  if (!phoneSuffixEl) return "";
  const suffix = sanitizePhoneSuffix(phoneSuffixEl.value);
  phoneSuffixEl.value = suffix;
  return `03${suffix}`;
}

function updateTotals() {
  if (!selectedProduct || !qtyEl || !cityEl) return;
  const qty = Math.max(1, Number(qtyEl.value) || 1);
  const city = cityEl.value;
  const originalShipping = ORIGINAL_SHIPPING_BY_CITY[city] ?? ORIGINAL_SHIPPING_BY_CITY.Default;
  const shipping = FREE_DELIVERY ? 0 : originalShipping;
  const subtotal = Number(selectedProduct.price_pkr || 0) * qty;
  const total = subtotal + shipping;

  const subtotalEl = document.getElementById("subtotal-text");
  const strikeEl = document.getElementById("shipping-strike-text");
  const shippingTextEl = document.getElementById("shipping-text");
  const totalTextEl = document.getElementById("total-text");

  if (subtotalEl) subtotalEl.textContent = formatPKR(subtotal);
  if (strikeEl && shippingTextEl) {
    if (FREE_DELIVERY) {
      strikeEl.classList.remove("hidden");
      strikeEl.textContent = formatPKR(originalShipping);
      shippingTextEl.textContent = "FREE";
      shippingTextEl.classList.add("free-badge");
    } else {
      strikeEl.classList.add("hidden");
      shippingTextEl.textContent = formatPKR(shipping);
      shippingTextEl.classList.remove("free-badge");
    }
  }
  if (totalTextEl) totalTextEl.textContent = formatPKR(total);
}

function selectProduct(product) {
  selectedProduct = product;
  if (!checkoutCard || !summaryEl || !qtyEl) return;
  checkoutCard.classList.remove("hidden");
  summaryEl.textContent = `${product.title} (${product.sku || ""}) — ${formatPKR(product.price_pkr)} each`;
  qtyEl.value = 1;
  updateTotals();
}

async function loadProducts() {
  const res = await fetch("./data/products.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`products.json HTTP ${res.status}`);
  const data = await res.json();
  products = Array.isArray(data) ? data : Array.isArray(data.products) ? data.products : [];

  if (!products.length) {
    showFatalError("No products found in data/products.json.");
    return;
  }

  catalogEl.innerHTML = products
    .map((p, idx) => {
      const img = Array.isArray(p.images) ? p.images[0] : "";
      return `
        <article class="card">
          ${img ? `<img src="${img}" alt="${p.title || "Product"}" loading="lazy" />` : ""}
          <h3>${p.title || "Product"}</h3>
          <p class="muted">${p.specs || ""}</p>
          <div class="price">${formatPKR(p.price_pkr)}</div>
          <button type="button" data-idx="${idx}">Order on COD</button>
        </article>
      `;
    })
    .join("");

  catalogEl.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectProduct(products[Number(btn.dataset.idx)]);
      checkoutCard?.scrollIntoView({ behavior: "smooth" });
    });
  });

  selectProduct(products[0]);
}

phoneSuffixEl?.addEventListener("input", () => {
  phoneSuffixEl.value = sanitizePhoneSuffix(phoneSuffixEl.value);
});

cityEl?.addEventListener("change", updateTotals);
qtyEl?.addEventListener("input", updateTotals);

formEl?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selectedProduct) return;

  const data = Object.fromEntries(new FormData(formEl).entries());
  const cleanPhone = getFullPhone();
  if (!/^03\d{9}$/.test(cleanPhone)) {
    statusEl.textContent = "Enter the remaining 9 digits (03 is already added).";
    phoneSuffixEl?.focus();
    return;
  }

  const qty = Math.max(1, Number(data.qty) || 1);
  const originalShipping = ORIGINAL_SHIPPING_BY_CITY[data.city] ?? ORIGINAL_SHIPPING_BY_CITY.Default;
  const shipping = FREE_DELIVERY ? 0 : originalShipping;
  const payload = {
    payment_method: "COD",
    product_id: selectedProduct.id,
    sku: selectedProduct.sku,
    title: selectedProduct.title,
    unit_price_pkr: selectedProduct.price_pkr,
    qty,
    original_shipping_pkr: originalShipping,
    shipping_pkr: shipping,
    total_pkr: Number(selectedProduct.price_pkr || 0) * qty + shipping,
    customer_name: String(data.customer_name || "").trim(),
    phone: cleanPhone,
    city: data.city,
    address: String(data.address || "").trim(),
  };

  submitBtn.disabled = true;
  statusEl.textContent = "Submitting COD order...";

  try {
    const res = await fetch("/.netlify/functions/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let result = {};
    try {
      result = JSON.parse(text);
    } catch {
      result = {};
    }
    if (!res.ok) throw new Error(result.error || `HTTP ${res.status}`);

    statusEl.textContent = `Order placed! Reference: ${result.order_id || "PENDING"}`;
    const orderId = result.order_id || "PENDING";
const waMessage = [
  "Assalam-o-Alaikum! I want to confirm my COD order:",
  `Order ID: ${orderId}`,
  `Name: ${payload.customer_name}`,
  `Phone: ${payload.phone}`,
  `City: ${payload.city}`,
  `Address: ${payload.address}`,
  `Item: ${payload.title} x ${payload.qty}`,
  `Total Payable (COD): ${formatPKR(payload.total_pkr)}`,
].join("\n");

if (waConfirmBox && waConfirmBtn) {
  waConfirmBtn.href = `https://wa.me/${STORE_WA_NUMBER}?text=${encodeURIComponent(waMessage)}`;
  waConfirmBox.classList.remove("hidden");
}
    formEl.reset();
    if (phoneSuffixEl) phoneSuffixEl.value = "";
    qtyEl.value = 1;
    updateTotals();
  } catch (err) {
    statusEl.textContent = `Could not submit order (${err.message}). Check netlify/functions/create-order.js.`;
  } finally {
    submitBtn.disabled = false;
  }
});

loadProducts().catch((err) => {
  showFatalError(err.message || "Failed to load products.");
});
