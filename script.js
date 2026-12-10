const API_BASE = "https://e-commerce-api1-upwe.onrender.com/api";

const state = {
  token: localStorage.getItem("shop_token") || "",
  role: localStorage.getItem("shop_role") || "",
  user: JSON.parse(localStorage.getItem("shop_user") || "null"),
  products: [],
  page: 1,
  limit: 9,
  search: "",
  sort: "newest"
};

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const money = amount =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "NGN"
  }).format(Number(amount || 0));

const safe = value =>
  String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

let toastTimer;

function notify(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    node.classList.remove("show");
  }, 3200);
}

// API REQUEST FUNCTION
async function request(path, options = {}) {
  const headers = {
    ...(options.headers || {})
  };

  if (options.body) {
    headers["Content-Type"] = "application/json";
  }

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  let response;

  try {
    response = await fetch(API_BASE + path, {
      ...options,
      headers
    });
  } catch {
    throw new Error(
      "Unable to fetch product. Check your network connection and try again."
    );
  }

  const raw = await response.text();

  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { message: raw };
  }

  if (!response.ok) {
    throw new Error(
      data.message || data.error || `Request failed (${response.status})`
    );
  }

  return data;
}

// NAVIGATION
function showView(name) {
  $$(".view").forEach(el => {
    el.classList.add("hidden");
  });

  $(`#${name}-view`).classList.remove("hidden");

  $$(".nav-link").forEach(el => {
    el.classList.toggle("active", el.dataset.view === name);
  });

  if (name === "admin" && state.role === "admin" && state.token) {
    openAdminDashboard();
  }
}

$$(".nav-link").forEach(btn => {
  btn.addEventListener("click", () => {
    showView(btn.dataset.view);
  });
});

// SESSION
function refreshSession() {
  const userName = state.user
    ? (
        typeof state.user.name === "string"
          ? state.user.name
          : [
              state.user.name,
            ].filter(Boolean).join(" ")
      )
    : "";

  $("#session-label").textContent =
    userName || state.user?.email || "Guest";

  $("#logout-btn").classList.toggle("hidden", !state.token);

  $("#admin-login-wrap").classList.toggle(
    "hidden",
    state.role === "admin" && !!state.token
  );

  $("#admin-dashboard").classList.toggle(
    "hidden",
    !(state.role === "admin" && state.token)
  );
}

function saveSession(payload, role) {
  state.token = payload.token || "";
  state.role = role;
  state.user = payload.user || null;

  localStorage.setItem("shop_token", state.token);
  localStorage.setItem("shop_role", role);

  // Store safe display information only.
  // Never store a password or password hash.
  const safeUser = state.user
    ? {
        _id: state.user._id,
        email: state.user.email,
        name: state.user.name,
        name: state.user.name
      }
    : null;

  localStorage.setItem("shop_user", JSON.stringify(safeUser));

  state.user = safeUser;

  refreshSession();
}

// LOGOUT
$("#logout-btn").addEventListener("click", () => {
  state.token = "";
  state.role = "";
  state.user = null;

  [
    "shop_token",
    "shop_role",
    "shop_user"
  ].forEach(key => {
    localStorage.removeItem(key);
  });

  refreshSession();
  showView("store");

  notify("You have been logged out.");
});

function setMessage(selector, message, success = false) {
  const el = $(selector);

  el.textContent = message;
  el.classList.toggle("success", success);
}

// CUSTOMER REGISTRATION
$("#register-form").addEventListener("submit", async event => {
  const form = event.currentTarget;
  event.preventDefault();

  const body = Object.fromEntries(
    new FormData(event.currentTarget).entries()
  );

  try {
    const result = await request("/users/sign-up", {
      method: "POST",
      body: JSON.stringify(body)
    });

    setMessage(
      "#register-message",
      "Account created successfully. Sign in now.",
      true
    );

    form.reset();

  } catch (error) {
    setMessage("#register-message", "Incomplete field");
  }
});

// CUSTOMER LOGIN
$("#login-form").addEventListener("submit", async event => {
  const form = event.currentTarget;
  event.preventDefault();

  const body = Object.fromEntries(
    new FormData(event.currentTarget).entries()
  );

  try {
    const result = await request("/users/login", {
      method: "POST",
      body: JSON.stringify(body)
    });

    saveSession(result, "user");

    setMessage(
      "#login-message",
      "Signed in successfully.",
      true
    );

    form.reset();

    notify("Welcome back.");

    showView("store");

  } catch (error) {
    setMessage("#login-message", error.message);
  }
});

// ADMIN REGISTRATION
$("#admin-register-form").addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;

  const body = {
    name: form.name.value.trim(),
    email: form.email.value.trim(),
    password: form.password.value
  };

  try {
    const result = await request("/admin/sign-up", {
      method: "POST",
      body: JSON.stringify(body)
    });

    setMessage(
      "#admin-register-message",
      "Admin account created.",
      true
    );

    form.reset();

  } catch (error) {
    setMessage("#admin-register-message", "Registration failed. missing field");
  }
});

// ADMIN LOGIN
$("#admin-login-form").addEventListener("submit", async event => {
  event.preventDefault();

  const body = Object.fromEntries(
    new FormData(event.currentTarget).entries()
  );

  try {
    const result = await request("/admin/login", {
      method: "POST",
      body: JSON.stringify(body)
    });

    saveSession(result, "admin");

    setMessage(
      "#admin-login-message",
      "Admin signed in.",
      true
    );

    openAdminDashboard();

  } catch (error) {
    setMessage(
      "#admin-login-message",
      error.message +
      " — the current admin fields do not match."
    );
  }
});

// GET PRODUCTS
async function loadProducts(reset = true) {
  if (reset) {
    state.page = 1;
  }

  const q = new URLSearchParams({
    page: state.page,
    limit: state.limit
  });

  if (state.search) {
    q.set("search", state.search);
  }

  if (state.sort === "price") {
    q.set("sort", "price");
  }

  try {
    const result = await request("/products?" + q);

    const products = Array.isArray(result.data)
      ? result.data
      : [];

    state.products = reset
      ? products
      : [...state.products, ...products];

    renderProducts();

    $("#product-count").textContent =
      `${state.products.length} product(s) shown`;

  } catch (error) {
    $("#products-grid").innerHTML = "";

    $("#products-empty").classList.remove("hidden");
    $("#products-empty").textContent = error.message;

    $("#product-count").textContent = "Could not load products";
  }
}

// DISPLAY PRODUCTS
function renderProducts() {
  $("#products-empty").classList.toggle(
    "hidden",
    state.products.length > 0
  );

  $("#products-grid").innerHTML =
    state.products.map((p, i) => `
      <article class="product-card">

        <div class="product-art">
          ${["✧", "◈", "◇", "✦", "⬡", "❖"][i % 6]}
        </div>

        <h3>${safe(p.name)}</h3>

        <p>
          ${safe(
            p.description ||
            p.category ||
            "Explore this product."
          )}
        </p>

        <div class="product-bottom">

          <span class="price">
            ${money(p.price)}
          </span>

          <span class="stock ${p.inStock ? "" : "out"}">
            ${p.inStock ? "In stock" : "Out of stock"}
          </span>

        </div>
      </article>
    `).join("");

  $("#load-more").classList.toggle(
    "hidden",
    state.products.length < state.page * state.limit
  );
}

// SEARCH
$("#search-form").addEventListener("submit", event => {
  event.preventDefault();

  state.search = $("#search-input").value.trim();
  state.sort = $("#sort-select").value;
  state.page = 1;

  loadProducts(true);
});

// SORT
$("#sort-select").addEventListener("change", () => {
  state.sort = $("#sort-select").value;
  loadProducts(true);
});

// LOAD MORE
$("#load-more").addEventListener("click", () => {
  state.page++;
  loadProducts(false);
});

// ADMIN DASHBOARD
function openAdminDashboard() {
  refreshSession();
  loadAdminProducts();
}

// ADMIN TABS
$$(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    $$(".tab-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });

    $$(".admin-panel").forEach(panel => {
      panel.classList.add("hidden");
    });

    $(`#${btn.dataset.adminTab}-panel`)
      .classList.remove("hidden");

    if (btn.dataset.adminTab === "users") {
      loadUsers();
    }

    if (btn.dataset.adminTab === "admins") {
      loadAdmins();
    }
  });
});

// RESET PRODUCT FORM
function resetProductForm() {
  const form = $("#product-form");

  form.reset();

  form.productId.value = "";

  $("#product-form-title").textContent = "Add a product";

  $("#cancel-edit").classList.add("hidden");

  form.inStock.checked = true;
}

$("#cancel-edit").addEventListener("click", resetProductForm);

// CREATE AND UPDATE PRODUCT
$("#product-form").addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;

  const id = form.productId.value.trim();

  const body = {
    name: form.name.value.trim(),
    price: Number(form.price.value),
    category: form.category.value.trim(),
    description: form.description.value.trim(),
    inStock: form.inStock.checked
  };

  try {
    const result = await request(
      id
        ? `/products/${encodeURIComponent(id)}`
        : "/products",
      {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(body)
      }
    );

    setMessage(
      "#product-form-message",
      result.message || "Product saved.",
      true
    );

    resetProductForm();

    loadAdminProducts();
    loadProducts(true);

  } catch (error) {
    setMessage("#product-form-message", error.message);

    if (id) {
      notify(
        "The repository product update handler has a validation-variable bug. The backend needs fixing."
      );
    }
  }
});

// ADMIN PRODUCT LIST
async function loadAdminProducts() {
  $("#admin-products").textContent = "Loading…";

  try {
    const result = await request(
      "/products?limit=100&page=1"
    );

    const products = result.data || [];

    $("#admin-products").innerHTML = products.length
      ? products.map(p => `
          <div class="admin-product-row">

            <div>
              <strong>${safe(p.name)}</strong>
              <small>
                ${money(p.price)} · ${safe(p.category)}
              </small>
            </div>

            <div class="row-actions">
              <button
                class="btn btn-outline"
                data-edit="${safe(p._id)}"
              >
                Edit
              </button>

              <button
                class="btn btn-outline"
                data-delete="${safe(p._id)}"
              >
                Delete
              </button>
            </div>

          </div>
        `).join("")
      : '<p class="muted">No products have been added yet.</p>';

    $$("[data-edit]").forEach(btn => {
      btn.addEventListener("click", () => {
        editProduct(btn.dataset.edit);
      });
    });

    $$("[data-delete]").forEach(btn => {
      btn.addEventListener("click", () => {
        deleteProduct(btn.dataset.delete);
      });
    });

  } catch (error) {
    $("#admin-products").textContent = error.message;
  }
}

$("#refresh-products").addEventListener(
  "click",
  loadAdminProducts
);

// EDIT PRODUCT
async function editProduct(id) {
  try {
    const result = await request(
      "/products/" + encodeURIComponent(id)
    );

    const p = result.data;

    if (!p) {
      throw new Error("API did not return this product.");
    }

    const form = $("#product-form");

    form.productId.value = p._id;
    form.name.value = p.name || "";
    form.price.value = p.price ?? "";
    form.category.value = p.category || "";
    form.description.value = p.description || "";
    form.inStock.checked = !!p.inStock;

    $("#product-form-title").textContent = "Edit product";

    $("#cancel-edit").classList.remove("hidden");

    form.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    notify(
      error.message +
      " — check getProductById in the backend."
    );
  }
}

// DELETE PRODUCT
async function deleteProduct(id) {
  if (!confirm("Delete this product? This cannot be undone.")) {
    return;
  }

  try {
    const result = await request(
      "/products/" + encodeURIComponent(id),
      {
        method: "DELETE"
      }
    );

    notify(result.message || "Product deleted.");

    loadAdminProducts();
    loadProducts(true);

  } catch (error) {
    notify(error.message);
  }
}

// GET CUSTOMERS
async function loadUsers() {
  $("#users-list").textContent = "Loading…";

  try {
    const result = await request("/users/users");

    $("#users-list").innerHTML = renderPeopleTable(
      result.users || [],
      ["firstName", "lastName", "email", "role"]
    );

  } catch (error) {
    $("#users-list").textContent = error.message;
  }
}

// GET ADMINS
async function loadAdmins() {
  $("#admins-list").textContent = "Loading…";

  try {
    const result = await request("/admin/admins");

    $("#admins-list").innerHTML = renderPeopleTable(
      result.admins || [],
      ["name", "firstName", "lastName", "email"]
    );

  } catch (error) {
    $("#admins-list").textContent = error.message;
  }
}

// DISPLAY CUSTOMER AND ADMIN TABLES
function renderPeopleTable(rows, fields) {
  if (!rows.length) {
    return '<p class="muted">No records found.</p>';
  }

  return `
    <table>
      <thead>
        <tr>
          ${fields.map(key => `<th>${safe(key)}</th>`).join("")}
        </tr>
      </thead>

      <tbody>
        ${rows.map(row =>
          "<tr>" +
          fields.map(key =>
            `<td>${safe(row[key] || "—")}</td>`
          ).join("") +
          "</tr>"
        ).join("")}
      </tbody>
    </table>
  `;
}

// REFRESH BUTTONS
$("#refresh-users").addEventListener(
  "click",
  loadUsers
);

$("#refresh-admins").addEventListener(
  "click",
  loadAdmins
);

// INITIALIZE
refreshSession();

loadProducts();

if (state.role === "admin" && state.token) {
  openAdminDashboard();
}