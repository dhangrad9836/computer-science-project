/* SEQ//LAB — shared helpers: project ordering, progress storage, escaping, highlighting */
window.SL = (function () {
  "use strict";

  var STORE_KEY = "seqlab.progress.v1";
  var LEVEL_ORDER = ["Beginner", "Intermediate", "Advanced", "Expert"];

  var rank = function (level) {
    var i = LEVEL_ORDER.indexOf(level);
    return i === -1 ? 99 : i;
  };

  function projects() {
    return (window.MRI_PROJECTS || []).slice().sort(function (a, b) {
      return rank(a.level) - rank(b.level);
    });
  }

  function readAll() {
    try {
      var parsed = JSON.parse(window.localStorage.getItem(STORE_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function writeAll(state) {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (err) {
      /* storage blocked — progress just won't persist */
    }
  }

  function projectDone(id) {
    var entry = readAll()[id];
    var list = entry && Array.isArray(entry.done) ? entry.done : [];
    var unique = [];
    list.forEach(function (n) {
      if (typeof n === "number" && n >= 1 && unique.indexOf(n) === -1) unique.push(n);
    });
    return unique.sort(function (a, b) {
      return a - b;
    });
  }

  function setStep(id, step, isDone) {
    var all = readAll();
    var entry = all[id] && Array.isArray(all[id].done) ? all[id].done : [];
    var next = entry.filter(function (n) {
      return n !== step;
    });
    if (isDone) next.push(step);
    all[id] = {
      done: next.sort(function (a, b) {
        return a - b;
      }),
      updated: Date.now(),
    };
    writeAll(all);
    return all[id].done;
  }

  function resetProject(id) {
    var all = readAll();
    delete all[id];
    writeAll(all);
  }

  var stepCount = function (p) {
    return Array.isArray(p.steps) ? p.steps.length : 0;
  };

  function doneCount(p) {
    var n = stepCount(p);
    return projectDone(p.id).filter(function (i) {
      return i <= n;
    }).length;
  }

  function totalSteps() {
    return projects().reduce(function (sum, p) {
      return sum + stepCount(p);
    }, 0);
  }

  function totalDone() {
    return projects().reduce(function (sum, p) {
      return sum + doneCount(p);
    }, 0);
  }

  function percent(p) {
    var n = stepCount(p);
    return n ? Math.round((doneCount(p) / n) * 100) : 0;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function escapeCode(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  /* Inline markdown for authored copy: `code` and **bold**. */
  function inline(text) {
    return escapeHtml(text)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  function minutes(m) {
    var n = Number(m) || 0;
    if (n < 60) return n + " min";
    var h = Math.floor(n / 60);
    var rest = n % 60;
    return rest ? h + "h " + rest + "m" : h + "h";
  }

  var LANGS = {
    python: ["g", [
      ["cmt", String.raw`#[^\n]*`],
      ["str", String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`],
      ["num", String.raw`\b\d+(?:\.\d+)?\b`],
      ["kw", String.raw`\b(?:False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|print|len|range|open|sorted|enumerate|zip|sum|min|max|str|int|float|list|dict|set|tuple|isinstance)\b`],
    ]],
    sql: ["gi", [
      ["cmt", String.raw`--[^\n]*`],
      ["str", String.raw`'(?:[^']|'')*'`],
      ["num", String.raw`\b\d+(?:\.\d+)?\b`],
      ["kw", String.raw`\b(?:SELECT|FROM|WHERE|GROUP|ORDER|BY|LIMIT|OFFSET|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|AS|CREATE|TABLE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|INDEX|VIEW|DROP|ALTER|WITH|OVER|PARTITION|ROW_NUMBER|RANK|DENSE_RANK|SUM|COUNT|AVG|MIN|MAX|CASE|WHEN|THEN|ELSE|END|AND|OR|NOT|NULL|IS|IN|LIKE|BETWEEN|PRIMARY|KEY|FOREIGN|REFERENCES|UNIQUE|DISTINCT|HAVING|EXPLAIN|QUERY|PLAN|ASC|DESC|IF|EXISTS)\b`],
    ]],
    javascript: ["g", [
      ["cmt", String.raw`//[^\n]*`],
      ["str", String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`],
      ["num", String.raw`\b\d+(?:\.\d+)?\b`],
      ["kw", String.raw`\b(?:const|let|var|function|return|if|else|for|while|of|in|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|null|undefined|true|false|this|document|window|fetch|setTimeout|addEventListener|querySelector|Number|String|Array|Object)\b`],
    ]],
    bash: ["g", [
      ["cmt", String.raw`#[^\n]*`],
      ["str", String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`],
      ["kw", String.raw`\b(?:cd|python|python3|pip|uvicorn|npm|npx|git|mkdir|export|source|curl|pytest|django-admin)\b`],
    ]],
  };

  var compiled = {};

  function highlighter(lang) {
    if (compiled[lang]) return compiled[lang];
    var spec = LANGS[lang];
    if (!spec) return null;
    var source = spec[1].map(function (pair) {
      return "(?<" + pair[0] + ">" + pair[1] + ")";
    }).join("|");
    return (compiled[lang] = new RegExp(source, spec[0]));
  }

  function highlight(code, lang) {
    var safe = escapeCode(code);
    var re = highlighter(String(lang || "").toLowerCase());
    if (!re) return safe;
    re.lastIndex = 0;
    return safe.replace(re, function (match) {
      var groups = arguments[arguments.length - 1] || {};
      var cls = groups.cmt !== undefined ? "cmt"
        : groups.str !== undefined ? "str"
        : groups.num !== undefined ? "num"
        : "kw";
      return '<span class="tok-' + cls + '">' + match + "</span>";
    });
  }

  return {
    LEVEL_ORDER: LEVEL_ORDER,
    projects: projects,
    projectDone: projectDone,
    setStep: setStep,
    resetProject: resetProject,
    totalSteps: totalSteps,
    totalDone: totalDone,
    percent: percent,
    escapeHtml: escapeHtml,
    inline: inline,
    minutes: minutes,
    highlight: highlight,
  };
})();
