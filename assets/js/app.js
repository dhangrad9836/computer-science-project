/* SEQ//LAB — home page: filters, search, project cards */
(function () {
  "use strict";

  var projects = SL.projects();
  var state = { level: "All", q: "" };
  var esc = SL.escapeHtml;

  var chipsEl = document.getElementById("level-chips");
  var gridEl = document.getElementById("grid");
  var searchEl = document.getElementById("q");

  document.getElementById("stat-projects").textContent = projects.length;
  document.getElementById("stat-steps").textContent = SL.totalSteps();
  document.getElementById("global-total").textContent = SL.totalSteps();
  document.getElementById("global-done").textContent = SL.totalDone();

  chipsEl.innerHTML = ["All"].concat(SL.LEVEL_ORDER).map(function (level) {
    var count = level === "All" ? projects.length : projects.filter(function (p) {
      return p.level === level;
    }).length;
    return '<button class="chip" type="button" data-level="' + esc(level) + '" aria-pressed="' +
      (state.level === level) + '">' + esc(level) + '<span class="count">' + count + "</span></button>";
  }).join("");

  function matches(p) {
    if (!state.q) return true;
    var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    var haystack = [p.title, p.tagline, p.track, p.level, p.mriAngle, p.outcome]
      .concat(p.topics || [], p.prereqs || []).join(" ").toLowerCase();
    return words.every(function (word) {
      return haystack.indexOf(word) !== -1;
    });
  }

  function card(p, index) {
    var pct = SL.percent(p);
    var topics = (p.topics || []).slice(0, 4).map(function (t) {
      return '<span class="topic">' + esc(t) + "</span>";
    }).join("");

    return '<a class="card" data-level="' + esc(p.level) + '" href="project.html?id=' + encodeURIComponent(p.id) + '">' +
      '<div class="card-top"><span class="badge">' + esc(p.level) + '</span>' +
      '<span class="card-index">' + String(index + 1).padStart(2, "0") + "</span></div>" +
      "<h3>" + esc(p.title) + "</h3>" +
      '<p class="tagline">' + esc(p.tagline) + "</p>" +
      (topics ? '<div class="topics">' + topics + "</div>" : "") +
      '<div class="card-foot"><span>' + p.steps.length + ' steps</span><span class="dot"></span>' +
      "<span>" + esc(SL.minutes(p.minutes)) + '</span><span class="track">' + esc(p.track) + "</span></div>" +
      (pct ? '<div class="card-progress"><div class="bar"><span style="width:' + pct +
        '%"></span></div><span class="pct">' + pct + "%</span></div>" : "") +
      "</a>";
  }

  function render() {
    var visible = projects.filter(function (p) {
      return (state.level === "All" || p.level === state.level) && matches(p);
    });
    gridEl.innerHTML = visible.length
      ? visible.map(function (p) {
          return card(p, projects.indexOf(p));
        }).join("")
      : '<div class="empty">No projects match that filter. Try “All” or a different search.</div>';
  }

  chipsEl.addEventListener("click", function (event) {
    var chip = event.target.closest("[data-level]");
    if (!chip) return;
    state.level = chip.getAttribute("data-level");
    chipsEl.querySelectorAll(".chip").forEach(function (el) {
      el.setAttribute("aria-pressed", String(el === chip));
    });
    render();
  });

  searchEl.addEventListener("input", function () {
    state.q = searchEl.value.trim();
    render();
  });

  render();
})();
