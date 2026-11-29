/*
 * Minimal DOM stub so app.js can be exercised under QuickJS.
 * Not a browser: it implements exactly the surface app.js touches.
 * Element ids, default values and attributes come from index.html (injected
 * by tests/run_tests.py), so the test starts from the page's real defaults.
 */

var window = globalThis;

var __timers = [];
function setTimeout(fn) { __timers.push(fn); return __timers.length; }
function clearTimeout() {}
function __runTimers() { var q = __timers; __timers = []; q.forEach(function (f) { f(); }); }

/* --- Intl.NumberFormat polyfill: only en-US decimal and currency --- */
var CURRENCY_SYMBOLS = {
  USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$", KRW: "₩"
};

function groupThousands(s) {
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function IntlNumberFormat(locale, options) {
  this.options = options || {};
}

IntlNumberFormat.prototype.format = function (value) {
  var o = this.options;
  var d = o.maximumFractionDigits;
  if (d === undefined) d = 2;
  if (o.minimumFractionDigits !== undefined) d = o.minimumFractionDigits;
  var neg = value < 0;
  var fixed = Math.abs(value).toFixed(d);
  var parts = fixed.split(".");
  var out = groupThousands(parts[0]) + (parts.length > 1 ? "." + parts[1] : "");
  if (neg && Number(fixed) !== 0) out = "-" + out;

  if (o.style === "currency") {
    var sym = CURRENCY_SYMBOLS[o.currency] || "";
    out = (o.currency === "KRW" ? sym : sym) + out;
  }
  return out;
};

var Intl = { NumberFormat: IntlNumberFormat };

/* --- element --- */
function ClassList(el) { this.el = el; this.set = {}; }
ClassList.prototype.add = function (name) { this.set[name] = true; };
ClassList.prototype.remove = function (name) { delete this.set[name]; };
ClassList.prototype.contains = function (name) { return !!this.set[name]; };
ClassList.prototype.toggle = function (name, force) {
  var want = force === undefined ? !this.set[name] : !!force;
  if (want) this.set[name] = true; else delete this.set[name];
  return want;
};

function Element(tag, id) {
  this.tagName = (tag || "div").toUpperCase();
  this.id = id || "";
  this.value = "";
  this.textContent = "";
  this.innerHTML = "";
  this.hidden = false;
  this.checked = false;
  this.style = {};
  this.attributes = {};
  this.handlers = {};
  this.classList = new ClassList(this);
  this.children = [];
  this.parentNode = null;
}

Element.prototype.addEventListener = function (type, fn) {
  (this.handlers[type] = this.handlers[type] || []).push(fn);
};

Element.prototype.dispatch = function (type, event) {
  var self = this;
  (this.handlers[type] || []).forEach(function (fn) { fn.call(self, event || {}); });
};

Element.prototype.setAttribute = function (k, v) { this.attributes[k] = String(v); };
Element.prototype.getAttribute = function (k) {
  return this.attributes[k] === undefined ? null : this.attributes[k];
};
Element.prototype.appendChild = function (child) {
  this.children.push(child);
  child.parentNode = this;
  return child;
};
Element.prototype.removeChild = function (child) {
  this.children = this.children.filter(function (c) { return c !== child; });
  child.parentNode = null;
  return child;
};
Element.prototype.select = function () {};
Element.prototype.focus = function () {};
Element.prototype.blur = function () {};

/* --- document --- */
var __byId = {};
var __segButtons = [];
var __prefixEls = [];

function __registerElement(spec) {
  var el = new Element(spec.tag, spec.id);
  if (spec.value !== undefined && spec.value !== null) el.value = String(spec.value);
  if (spec.checked) el.checked = true;
  if (spec.hidden) el.hidden = true;
  if (spec.text !== undefined) el.textContent = spec.text;
  if (spec.attrs) {
    Object.keys(spec.attrs).forEach(function (k) { el.attributes[k] = String(spec.attrs[k]); });
  }
  if (spec.classes) spec.classes.forEach(function (c) { el.classList.add(c); });
  __byId[spec.id] = el;
  return el;
}

var document = {
  readyState: "complete",
  body: new Element("body"),
  getElementById: function (id) { return __byId[id] || null; },
  createElement: function (tag) { return new Element(tag); },
  addEventListener: function () {},
  execCommand: function () { return true; },
  querySelectorAll: function (selector) {
    if (selector === ".seg[data-units]") return __segButtons;
    if (selector === ".prefix.currency") return __prefixEls;
    return [];
  }
};

var navigator = {
  clipboard: {
    writeText: function (text) {
      navigator.__lastCopied = text;
      return { then: function (onOk) { onOk(); } };
    }
  },
  __lastCopied: null
};

function __initDom(payload) {
  payload.elements.forEach(__registerElement);
  payload.segments.forEach(function (spec) {
    var el = new Element("button", "");
    el.attributes["data-units"] = spec.units;
    if (spec.active) el.classList.add("is-active");
    __segButtons.push(el);
  });
  payload.prefixes.forEach(function (p) {
    if (typeof p === "string") {
      if (__byId[p]) __prefixEls.push(__byId[p]);
      return;
    }
    // A prefix span without an id: the stub keeps it as its own element so the
    // currency symbol can be read back the way app.js writes it.
    var el = new Element("span", "");
    el.textContent = p.text || "";
    __prefixEls.push(el);
  });
}
