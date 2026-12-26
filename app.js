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
const phoneEl = document.getElementById("phone-input");
const cityEl = document.getElementById("city-select");
const qtyEl = document.getElementById("qty-input");
const statusEl = document.getElementById("order-status");
const submitBtn = document.getElementById("submit-btn");

function formatPKR(amount) {
  return `Rs. ${Number(amount).toLocaleString("en-PK")}`;
}

function sanitizePhone(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 11);
}

function updateTotals() {
  if (!selectedProduct) return;
  const qty = Math.max(1, Number(qtyEl.value) || 1);
  const city = cityEl.value;
  const originalShipping = ORIGINAL_SHIPPING_BY_CITY[city] ?? ORIGINAL_SHIPPING_BY_CITY.Default;
  const shipping = FREE_DELIVERY ? 0 : originalShipping;
  const subtotal = selectedProduct.price_pkr * qty;
  const total = subtotal + shipping;

  const strikeEl = document.getElementById("shipping-strike-text");
  const shippingTextEl = document.getElementById("shipping-text");

  document.getElementById("subtotal-text").textContent = formatPKR(subtotal);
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

phoneEl.addEventListener("input", () => {
  phoneEl.value = sanitizePhone(phoneEl.value);
});

cityEl.addEventListener("change", updateTotals);
qtyEl.addEventListener("input", updateTotals);

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selectedProduct) return;

  const data = Object.fromEntries(new FormData(formEl).entries());
  const cleanPhone = sanitizePhone(data.phone);
  phoneEl.value = cleanPhone;

  if (!/^03\d{9}$/.test(cleanPhone)) {
    statusEl.textContent = "Enter a valid 11-digit Pakistani mobile number (03XXXXXXXXX).";
    phoneEl.focus();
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
    const text = await res.text();
    let result = {};
    try {
      result = JSON.parse(text);
    } catch {
      result = {};
    }
    if (!res.ok) throw new Error(result.error || `HTTP ${res.status}`);

    statusEl.textContent = `Order placed! Reference: ${result.order_id || "PENDING"}`;
    formEl.reset();
    qtyEl.value = 1;
    updateTotals();
  } catch (err) {
    statusEl.textContent = `Could not submit order (${err.message}). Check netlify/functions/create-order.js.`;
  } finally {
    submitBtn.disabled = false;
  }
});

loadProducts().catch(() => {
  catalogEl.innerHTML = `<p class="card">Failed to load products.</p>`;
});

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Method not allowed" }),
    };
  }

  let order;
  try {
    order = JSON.parse(event.body || "{}");
  } catch {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Invalid JSON payload" }),
    };
  }

  const phone = String(order.phone || "").replace(/\D/g, "");
  if (!order.customer_name || !/^03\d{9}$/.test(phone) || !order.address || !order.city) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Missing or invalid customer details" }),
    };
  }

  const qty = Math.max(1, Number(order.qty) || 1);
  const unitPrice = Number(order.unit_price_pkr) || 699;
  const shipping = 0; // Free delivery active
  const totalPkr = unitPrice * qty + shipping;
  const orderId = `TS-${Date.now().toString().slice(-6)}`;

  // Optional: forward order to a Google Sheets webhook set in Netlify Environment Variables
  const webhookUrl = process.env.ORDER_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...order, phone, shipping_pkr: shipping, total_pkr: totalPkr, order_id: orderId }),
      });
    } catch (err) {
      console.error("Webhook forward failed:", err);
    }
  }

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ok: true,
      order_id: orderId,
      total_pkr: totalPkr,
      status: "PENDING_COD",
    }),
  };
};

const phoneSuffixEl = document.getElementById("phone-suffix-input");

function sanitizePhoneSuffix(value) {
  let digits = String(value || "").replace(/\D/g, "");
  // If user pastes full 03XXXXXXXXX or 923XXXXXXXXX, trim the prefix automatically
  if (digits.startsWith("923") && digits.length >= 12) {
    digits = digits.slice(3);
  } else if (digits.startsWith("03") && digits.length >= 11) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 9);
}

function getFullPhone() {
  const suffix = sanitizePhoneSuffix(phoneSuffixEl.value);
  phoneSuffixEl.value = suffix;
  return `03${suffix}`;
}

phoneSuffixEl.addEventListener("input", () => {
  phoneSuffixEl.value = sanitizePhoneSuffix(phoneSuffixEl.value);
});

const cleanPhone = getFullPhone();
if (!/^03\d{9}$/.test(cleanPhone)) {
  statusEl.textContent = "Enter the remaining 9 digits (03 is already added).";
  phoneSuffixEl.focus();
  return;
}
// payload.phone = cleanPhone
