/* The day calendar of /reading and /projects: one square per day, weeks as columns, like GitHub's contribution graph.
   Calendar.draw(box, opts) fills the <table> and the tooltip inside a .cal box (styles in media/calendar.css).
   opts.days   {"YYYY-MM-DD": value} for the days that have something
   opts.count  function (value) -> number for that day
   opts.level  function (value, number) -> 1 to 4, the shade of green
   opts.label  function (value, number) -> tooltip text before " on <date>" (value is undefined on empty days)
   opts.start  first day to draw (default: 364 days before the last one)
   opts.end    last day to draw (default: today in Honolulu, or the last day in opts.days if later) */
(function () {
  var DAY = 864e5;
  var iso = function (t) { return new Date(t).toISOString().slice(0, 10); };
  var utc = function (s) { return Date.parse(s + "T00:00:00Z"); };
  var fmt = function (t, o) { o.timeZone = "UTC"; return new Intl.DateTimeFormat("en-US", o).format(t); };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  function draw(box, opts) {
    var days = opts.days, grid = box.querySelector("table"), w, d;
    var here = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Honolulu" }).format(new Date());
    var end = utc(opts.end || [here].concat(Object.keys(days)).sort().pop());
    var first = opts.start ? utc(opts.start) : end - 364 * DAY, start = first - new Date(first).getUTCDay() * DAY;
    var weeks = Math.ceil((end - start + DAY) / (7 * DAY));

    var thead = grid.appendChild(el("thead")), hr = thead.appendChild(el("tr")), span = 0, name = "";
    hr.appendChild(el("th")).appendChild(el("span", "vh", "Day"));
    var month = function () {
      if (!span) return;
      var th = el("th", "", span > 1 ? name : ""); th.colSpan = span; th.scope = "colgroup"; hr.appendChild(th);
    };
    for (w = 0; w < weeks; w++) {
      var m = fmt(start + w * 7 * DAY, { month: "short" });
      if (m !== name) { month(); name = m; span = 0; }
      span++;
    }
    month();

    var tbody = grid.appendChild(el("tbody"));
    for (d = 0; d < 7; d++) {
      var tr = tbody.appendChild(el("tr")), th = el("th"), dn = fmt(start + d * DAY, { weekday: "short" });
      th.scope = "row"; th.appendChild(el("span", d % 2 ? "" : "vh", dn)); tr.appendChild(th);
      for (w = 0; w < weeks; w++) {
        var t = start + (w * 7 + d) * DAY, td = tr.appendChild(el("td"));
        if (t < first || t > end) continue;
        var v = days[iso(t)], n = v === undefined ? 0 : opts.count(v), sq = td.appendChild(el("i"));
        if (n) sq.setAttribute("data-l", opts.level(v, n));
        td.setAttribute("data-tip", opts.label(v, n) + " on " + fmt(t, { month: "long", day: "numeric", year: "numeric" }));
        td.appendChild(el("span", "vh", td.getAttribute("data-tip")));
      }
    }
    var scroll = grid.parentNode; scroll.scrollLeft = scroll.scrollWidth;
    tips(box);
  }

  function tips(box) {
    var tip = box.querySelector(".cal__tip"), on = null;
    var show = function (ev) {
      var td = ev.target.closest && ev.target.closest("td[data-tip]");
      if (on) on.classList.remove("on");
      on = td; tip.hidden = !td; if (!td) return;
      td.classList.add("on"); tip.textContent = td.getAttribute("data-tip");
      var a = td.getBoundingClientRect(), b = box.getBoundingClientRect(), half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half + 4, Math.min(b.width - half - 4, a.left - b.left + a.width / 2)) + "px";
      tip.style.top = (a.top - b.top - 6) + "px";
    };
    box.addEventListener("mouseover", show); box.addEventListener("click", show);
    box.addEventListener("mouseleave", function () { show({ target: box }); });
  }

  window.Calendar = { draw: draw };
})();
