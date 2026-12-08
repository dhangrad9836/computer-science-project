/* SEQ//LAB — walkthrough page: step navigation, checkpoints, saved progress */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var project = SL.projects().filter(function (p) {
    return p.id === (params.get("id") || params.get("p"));
  })[0];

  var headEl = document.getElementById("walk-head");
  var sideEl = document.getElementById("steps-panel");
  var viewEl = document.getElementById("step-view");

  if (!project) {
    document.title = "Project not found — SEQ//LAB";
    headEl.innerHTML = '<a class="backlink" href="index.html">&larr; All projects</a>' +
      '<div class="notfound"><h1>That project does not exist.</h1>' +
      '<p>The link may be out of date. <a href="index.html">Browse the projects</a>.</p></div>';
    sideEl.remove();
    viewEl.remove();
    return;
  }

  var esc = SL.escapeHtml;
  var steps = project.steps;
  var total = steps.length;
  var current = 0;
  var barEl, pctEl, countEl;

  var ICON_BACK = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M13 8H4M7.5 4l-4 4 4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_CHECK = '<svg width="17" height="17" viewBox="0 0 20 20" fill="none">' +
    '<circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.4"/>' +
    '<path d="m6.5 10.2 2.4 2.4 4.6-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  document.title = project.title + " — SEQ//LAB";

  function doneSet() {
    return new Set(SL.projectDone(project.id));
  }

  function validDone(set) {
    return Array.from(set).filter(function (n) {
      return n <= total;
    });
  }

  function firstIncomplete(set) {
    for (var i = 1; i <= total; i++) {
      if (!set.has(i)) return i;
    }
    return 1;
  }

  function listHtml(items) {
    return "<ul>" + (items || []).map(function (item) {
      return "<li>" + SL.inline(item) + "</li>";
    }).join("") + "</ul>";
  }

  function codeHtml(step, index) {
    if (!step.code) return "";
    var lang = String(step.language || "text").toLowerCase();
    return '<div class="code-wrap"><div class="code-head">' +
      '<span class="code-file">' + esc(lang) + '</span>' +
      '<button type="button" class="copy-btn" data-copy="' + index + '">Copy</button>' +
      "</div><pre><code>" + SL.highlight(step.code, lang) + "</code></pre></div>";
  }

  function head() {
    headEl.innerHTML = '<a class="backlink" href="index.html">' + ICON_BACK + "All projects</a>" +
      '<div class="walk-title-row" data-level="' + esc(project.level) + '">' +
      '<span class="badge">' + esc(project.level) + "</span></div>" +
      "<h1>" + esc(project.title) + "</h1>" +
      '<p class="walk-tagline">' + esc(project.tagline) + "</p>" +
      '<div class="walk-meta">' +
      '<span class="meta-chip"><strong>' + total + "</strong> steps</span>" +
      '<span class="meta-chip"><strong>' + esc(SL.minutes(project.minutes)) + "</strong> estimated</span>" +
      '<span class="meta-chip">' + esc(project.track) + "</span>" +
      '<span class="meta-chip" id="walk-count"></span></div>' +
      '<div class="walk-progress"><div class="bar"><span id="walk-bar"></span></div>' +
      '<span class="pct" id="walk-pct"></span></div>';

    barEl = document.getElementById("walk-bar");
    pctEl = document.getElementById("walk-pct");
    countEl = document.getElementById("walk-count");
  }

  function sidebar(set) {
    var items = steps.map(function (step, i) {
      var n = i + 1;
      return '<button type="button" class="step-link' + (set.has(n) ? " done" : "") +
        '" data-step="' + n + '"' + (current === n ? ' aria-current="true"' : "") + ">" +
        '<span class="n">' + String(n).padStart(2, "0") + '</span>' +
        '<span class="label">' + esc(step.title) + "</span></button>";
    }).join("");

    sideEl.innerHTML = "<h2>Walkthrough</h2>" +
      '<div class="step-list">' +
      '<button type="button" class="step-link" data-step="0"' + (current === 0 ? ' aria-current="true"' : "") + ">" +
      '<span class="n">—</span><span class="label">Overview</span></button>' + items + "</div>" +
      '<div class="side-foot"><span class="side-count">' + validDone(set).length + " / " + total +
      ' done</span><button type="button" class="linkbtn" data-reset>Reset</button></div>';
  }

  function stepView(set) {
    var i = current - 1;
    var step = steps[i];
    var done = set.has(current);

    return '<div class="step-kicker">Step ' + current + " of " + total + "</div>" +
      "<h2>" + esc(step.title) + "</h2>" +
      '<div class="goal"><p>' + SL.inline(step.goal) + "</p></div>" +
      (step.concepts && step.concepts.length
        ? '<div class="concepts">' + step.concepts.map(function (c) {
            return '<span class="concept">' + esc(c) + "</span>";
          }).join("") + "</div>"
        : "") +
      (step.instructions && step.instructions.length
        ? '<ul class="instr">' + step.instructions.map(function (line) {
            return "<li>" + SL.inline(line) + "</li>";
          }).join("") + "</ul>"
        : "") +
      codeHtml(step, i) +
      '<div class="checkpoint"><span class="ico" aria-hidden="true">' + ICON_CHECK + "</span>" +
      "<div><h4>Checkpoint</h4><p>" + SL.inline(step.check) + "</p></div></div>" +
      (step.hint
        ? '<details class="hint"><summary>Stuck? Open the hint</summary><p>' + SL.inline(step.hint) + "</p></details>"
        : "") +
      '<div class="step-nav">' +
      '<button type="button" class="btn ghost" data-nav="prev"' + (i === 0 ? " disabled" : "") + ">&larr; Previous</button>" +
      '<button type="button" class="done-toggle" data-complete="' + current + '" aria-pressed="' + done + '">' +
      '<span class="box" aria-hidden="true">' + (done ? "✓" : "") + "</span>" +
      (done ? "Step complete" : "Mark step complete") + "</button>" +
      '<span class="spacer"></span>' +
      '<button type="button" class="btn' + (i === total - 1 ? " primary" : "") + '" data-nav="next">' +
      (i === total - 1 ? "Finish walkthrough" : "Next step &rarr;") + "</button></div>";
  }

  function overviewView(set) {
    var count = validDone(set).length;
    var allDone = count === total;

    return '<div class="overview"><div class="step-kicker">Overview</div>' +
      "<h2>" + (allDone ? "You have finished this walkthrough" : "What you are building") + "</h2>" +
      '<p class="mri-note">' + SL.inline(project.mriAngle) + "</p>" +
      '<div class="overview-grid">' +
      '<div class="ov-card"><h4>Outcome</h4><p>' + SL.inline(project.outcome) + "</p></div>" +
      '<div class="ov-card"><h4>Prerequisites</h4>' + listHtml(project.prereqs) + "</div>" +
      '<div class="ov-card"><h4>Topics covered</h4>' + listHtml(project.topics) + "</div>" +
      '<div class="ov-card"><h4>At a glance</h4><p>' + total + " guided steps · " +
      esc(SL.minutes(project.minutes)) + " · " + esc(project.track) + "</p></div>" +
      (project.extensions && project.extensions.length
        ? '<div class="ov-card wide"><h4>When you finish, try</h4>' + listHtml(project.extensions) + "</div>"
        : "") +
      "</div>" +
      '<p class="overview-note">Work through the steps in order — each one continues the file from the step before it. ' +
      "Your progress is saved in this browser as you mark steps complete.</p>" +
      '<div class="step-nav"><button type="button" class="btn primary" data-nav="start">' +
      (allDone ? "Review step 1" : count ? "Continue at step " + firstIncomplete(set) : "Start step 1") +
      " &rarr;</button>" +
      (count ? '<span class="done-note">' + Math.round((count / total) * 100) + "% complete</span>" : "") +
      "</div></div>";
  }

  function render() {
    var set = doneSet();
    var count = validDone(set).length;
    var pct = Math.round((count / total) * 100);

    sidebar(set);
    viewEl.innerHTML = current ? stepView(set) : overviewView(set);
    barEl.style.width = pct + "%";
    pctEl.textContent = pct + "%";
    countEl.textContent = count + " / " + total + " complete";
  }

  function go(index) {
    current = Math.max(0, Math.min(total, index));
    render();
    document.getElementById("walk-layout").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function copyText(text, button) {
    function done() {
      button.textContent = "Copied";
      button.classList.add("copied");
      window.setTimeout(function () {
        button.textContent = "Copy";
        button.classList.remove("copied");
      }, 1400);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () {});
      return;
    }
    var area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      done();
    } catch (err) {
      /* clipboard unavailable */
    }
    area.remove();
  }

  document.addEventListener("click", function (event) {
    var target = event.target.closest("[data-copy], [data-reset], [data-complete], [data-nav], [data-step]");
    if (!target) return;

    if (target.hasAttribute("data-copy")) {
      var step = steps[Number(target.getAttribute("data-copy"))];
      if (step) copyText(step.code, target);
      return;
    }
    if (target.hasAttribute("data-reset")) {
      if (window.confirm("Clear your progress for " + project.title + "?")) {
        SL.resetProject(project.id);
        go(0);
      }
      return;
    }
    if (target.hasAttribute("data-complete")) {
      var n = Number(target.getAttribute("data-complete"));
      SL.setStep(project.id, n, !doneSet().has(n));
      render();
      return;
    }

    var action = target.getAttribute("data-nav");
    if (action === "start") go(firstIncomplete(doneSet()));
    else if (action === "prev") go(current - 1);
    else if (action === "next") {
      if (current === total) {
        SL.setStep(project.id, total, true);
        go(0);
      } else {
        go(current + 1);
      }
    } else {
      go(Number(target.getAttribute("data-step")));
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.target.matches("input, textarea, select")) return;
    if (event.key === "ArrowRight" && current < total) go(current + 1);
    else if (event.key === "ArrowLeft" && current > 0) go(current - 1);
  });

  head();
  render();
})();
