const https = require("https");
const { URL } = require("url");

function json(statusCode, payload) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
    body: JSON.stringify(payload),
  };
}

function postJson(webhookUrl, bodyObj, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(webhookUrl);
    } catch (err) {
      return reject(new Error("Invalid ORDER_WEBHOOK_URL"));
    }

    const bodyStr = JSON.stringify(bodyObj);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(bodyStr),
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        resolve({ statusCode: res.statusCode || 200 });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Webhook timeout"));
    });
    req.on("error", reject);
    req.write(bodyStr);
    req.end();
  });
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod === "OPTIONS") {
      return json(204, {});
    }

    if (event.httpMethod !== "POST") {
      return json(405, { error: "Method not allowed" });
    }

    let order = {};
    try {
      order = JSON.parse(event.body || "{}");
    } catch {
      return json(400, { error: "Invalid JSON payload" });
    }

    const customerName = String(order.customer_name || "").trim();
    const phone = String(order.phone || "").replace(/\D/g, "");
    const city = String(order.city || "").trim();
    const address = String(order.address || "").trim();

    if (!customerName || !/^03\d{9}$/.test(phone) || !city || !address) {
      return json(400, {
        error: "Please provide name, valid 03XXXXXXXXX phone, city, and address.",
      });
    }

    const qty = Math.min(20, Math.max(1, Number(order.qty) || 1));
    const unitPrice = Number(order.unit_price_pkr) > 0 ? Number(order.unit_price_pkr) : 699;
    const shipping = 0; // Free delivery active
    const totalPkr = unitPrice * qty + shipping;
    const orderId = `TS-${Date.now().toString().slice(-6)}`;

    const normalizedOrder = {
      order_id: orderId,
      payment_method: "COD",
      product_id: order.product_id || "cable-3in1-braided",
      sku: order.sku || "TS-CBL-3IN1",
      title: order.title || "3-In-1 Smart Charging Cable",
      unit_price_pkr: unitPrice,
      qty,
      shipping_pkr: shipping,
      total_pkr: totalPkr,
      customer_name: customerName,
      phone,
      city,
      address,
      created_at: new Date().toISOString(),
    };

    const webhookUrl = process.env.ORDER_WEBHOOK_URL;
    if (webhookUrl) {
      try {
        await postJson(webhookUrl, normalizedOrder);
      } catch (webhookErr) {
        console.error("Webhook warning:", webhookErr.message);
      }
    }

    return json(200, {
      ok: true,
      order_id: orderId,
      total_pkr: totalPkr,
      status: "PENDING_COD",
    });
  } catch (err) {
    console.error("create-order error:", err);
    return json(500, { error: "Server error while creating order" });
  }
};
