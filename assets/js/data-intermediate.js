// Intermediate projects — SEQ//LAB
window.MRI_PROJECTS = window.MRI_PROJECTS || [];
window.MRI_PROJECTS.push(
  {
    id: "exam-sql",
    title: "Exam Log Database",
    level: "Intermediate",
    track: "Python · SQL",
    minutes: 60,
    tagline: "Turn a PACS export into a database you can actually question.",
    mriAngle: "Every scanner logs what it did. Being able to query exam durations, no-shows and protocol mix is how a department finds the lost time in its day.",
    outcome: "A loaded SQLite database, a set of saved queries, and a CSV summary you can hand to a lead technologist.",
    topics: ["SQLite", "Schema design", "JOIN & GROUP BY", "Window functions", "Query plans"],
    prereqs: ["Basic SELECT ... WHERE experience", "Python 3.10 or newer", "Three CSV exports to load"],
    steps: [
      {
        title: "Model the department in schema.sql",
        goal: "Create three related tables that mirror what a PACS export contains: patients, protocols and exams.",
        concepts: ["Keys and constraints", "Foreign keys", "CHECK constraints"],
        instructions: [
          "Create a folder `exam-log/` and save the code as `schema.sql`. Every other file in this project lives beside it.",
          "`exams` points at its parents with **foreign keys**, and `status` is limited by a **CHECK**, so a typo like `No Show` fails loudly instead of quietly creating a fourth category.",
          "Timestamps are `TEXT` in ISO form (`YYYY-MM-DD HH:MM:SS`). SQLite has no date type; `julianday()` parses exactly this shape, which step 4 needs.",
          "The exports you are loading have these columns: `patients.csv` (patient_id, mrn, birth_year, sex), `protocols.csv` (protocol_code, description, sequence, tr_ms, te_ms, slice_thickness_mm), `exams.csv` (exam_id, accession, patient_id, protocol_code, scanner, scheduled_at, started_at, ended_at, status)."
        ],
        code: String.raw`-- schema.sql — the smallest model that still answers real questions

CREATE TABLE patients (
    patient_id  TEXT PRIMARY KEY,
    mrn         TEXT NOT NULL UNIQUE,
    birth_year  INTEGER NOT NULL,
    sex         TEXT NOT NULL CHECK (sex IN ('F', 'M', 'X'))
);

CREATE TABLE protocols (
    protocol_code       TEXT PRIMARY KEY,
    description         TEXT NOT NULL,
    sequence            TEXT NOT NULL,
    tr_ms               INTEGER,
    te_ms               INTEGER,
    slice_thickness_mm  REAL
);

CREATE TABLE exams (
    exam_id       INTEGER PRIMARY KEY,
    accession     TEXT NOT NULL UNIQUE,
    patient_id    TEXT NOT NULL REFERENCES patients(patient_id),
    protocol_code TEXT NOT NULL REFERENCES protocols(protocol_code),
    scanner       TEXT NOT NULL,
    scheduled_at  TEXT NOT NULL,
    started_at    TEXT,
    ended_at      TEXT,
    status        TEXT NOT NULL
                  CHECK (status IN ('Completed', 'Cancelled', 'No-show'))
);`,
        language: "sql",
        check: "Run `sqlite3 exam_log.db < schema.sql`, then `.schema exams` — all three tables and the CHECK constraints should be listed.",
        hint: "SQLite ignores foreign keys unless you send PRAGMA foreign_keys = ON on every connection, including the one Python opens."
      },
      {
        title: "Load the CSV export with executemany",
        goal: "Build the database from schema.sql and insert all three CSV files in one pass.",
        concepts: ["sqlite3 connection", "Parameter binding", "executemany"],
        instructions: [
          "Save the code as `build_db.py` and run it once. Delete `exam_log.db` whenever you want a clean rebuild.",
          "Named placeholders (`:patient_id`) map straight onto CSV headers, so `csv.DictReader` rows can be passed to `executemany` without rewriting them.",
          "Build order matters: patients and protocols must exist before exams reference them, otherwise the foreign key rejects the rows."
        ],
        code: String.raw`# build_db.py — create the database and load every export
import csv
import sqlite3
from pathlib import Path

DB = "exam_log.db"
SCHEMA = Path("schema.sql").read_text(encoding="utf-8")


def rows(path):
    with open(path, newline="", encoding="utf-8") as fh:
        yield from csv.DictReader(fh)


con = sqlite3.connect(DB)
con.execute("PRAGMA foreign_keys = ON")
con.executescript(SCHEMA)

con.executemany(
    "INSERT INTO patients VALUES (:patient_id, :mrn, :birth_year, :sex)",
    rows("patients.csv"),
)
con.executemany(
    "INSERT INTO protocols VALUES "
    "(:protocol_code, :description, :sequence, :tr_ms, :te_ms, :slice_thickness_mm)",
    rows("protocols.csv"),
)
con.executemany(
    "INSERT INTO exams VALUES "
    "(:exam_id, :accession, :patient_id, :protocol_code, :scanner, "
    ":scheduled_at, :started_at, :ended_at, :status)",
    rows("exams.csv"),
)
con.commit()
print("exams loaded:", con.execute("SELECT COUNT(*) FROM exams").fetchone()[0])
con.close()`,
        language: "python",
        check: "Run `python build_db.py` and confirm the printed exam count matches the number of data rows in exams.csv.",
        hint: "If the insert fails on a foreign key, one CSV references a protocol_code or patient_id that is missing from the other exports."
      },
      {
        title: "Ask the first questions with WHERE and ORDER BY",
        goal: "Write a tiny query helper and pull the rows a lead technologist asks for first.",
        concepts: ["sqlite3.Row", "Parameterised WHERE", "ORDER BY ... LIMIT"],
        instructions: [
          "Save as `query.py` in the same folder and run it after `build_db.py`.",
          "`con.row_factory = sqlite3.Row` makes each result behave like a dict, so `dict(row)` prints readable column names.",
          "Never build a WHERE clause with an f-string. Pass a tuple of parameters instead; that is also what keeps the query cached by SQLite."
        ],
        code: String.raw`# query.py — ad-hoc questions against the loaded database
import sqlite3

con = sqlite3.connect("exam_log.db")
con.row_factory = sqlite3.Row


def show(sql, params=()):
    for row in con.execute(sql, params):
        print(dict(row))


show(
    "SELECT accession, scheduled_at, status FROM exams "
    "WHERE status = 'No-show' ORDER BY scheduled_at DESC LIMIT 5"
)
print("---")

for status in ("Completed", "Cancelled", "No-show"):
    count = con.execute(
        "SELECT COUNT(*) FROM exams WHERE status = ?", (status,)
    ).fetchone()[0]
    print(f"{status:10} {count:>4}")`,
        language: "python",
        check: "The script prints up to five no-shows newest first, then three status totals that add up to the row count from step 2.",
        hint: "Ordering by scheduled_at works because the timestamps are fixed-width ISO text, which sorts correctly as a string."
      },
      {
        title: "Aggregate with JOIN and GROUP BY",
        goal: "Answer the two questions every department asks: how long does each protocol take, and how often do patients not arrive?",
        concepts: ["JOIN", "GROUP BY with HAVING", "Date arithmetic"],
        instructions: [
          "Save as `report.py`. The duration expression subtracts two `julianday()` values, which returns days, so multiply by 24 × 60 for minutes.",
          "`HAVING COUNT(*) >= 2` drops protocols with a single exam — one 9-minute scan is not a useful mean.",
          "The no-show rate divides a conditional SUM by the total. In SQLite `status = 'No-show'` evaluates to 1 or 0, so summing it counts matches."
        ],
        code: String.raw`# report.py — protocol averages and no-show rate
import sqlite3

con = sqlite3.connect("exam_log.db")
con.row_factory = sqlite3.Row

PROTOCOL_STATS = """
SELECT pr.description,
       COUNT(*) AS exams,
       ROUND(AVG(
           (julianday(e.ended_at) - julianday(e.started_at)) * 24 * 60
       ), 1) AS avg_minutes
FROM exams AS e
JOIN protocols AS pr ON pr.protocol_code = e.protocol_code
WHERE e.status = 'Completed'
GROUP BY pr.protocol_code
HAVING COUNT(*) >= 2
ORDER BY exams DESC;
"""

for row in con.execute(PROTOCOL_STATS):
    print(f"{row['description']:<28}{row['exams']:>4}{row['avg_minutes']:>9} min")

row = con.execute("""
    SELECT COUNT(*) AS exams,
           SUM(status = 'No-show') AS no_shows,
           ROUND(100.0 * SUM(status = 'No-show') / COUNT(*), 1) AS pct
    FROM exams
""").fetchone()
print(f"\nno-show rate: {row['pct']}% ({row['no_shows']} of {row['exams']})")`,
        language: "python",
        check: "You get a table of protocols with exam counts and average minutes, plus a no-show percentage between 0 and 100.",
        hint: "Inspecting one row with a NULL ended_at will show NULL minutes; filter on status = 'Completed' first, as the query does."
      },
      {
        title: "Running totals with a window function",
        goal: "Show how each scanner's completed volume accumulates day by day, without writing a self-join.",
        concepts: ["Window functions", "PARTITION BY", "Aggregate over aggregate"],
        instructions: [
          "Save as `window.py`. Window functions run after GROUP BY, which is why `SUM(COUNT(*)) OVER (...)` is legal.",
          "`PARTITION BY scanner` restarts the running total for each room; `ORDER BY day` inside the OVER clause makes it cumulative rather than a grand total.",
          "`RANK()` over each day shows which scanner carried the list — useful when one room is silently absorbing the overflow."
        ],
        code: String.raw`# window.py — daily volume and cumulative totals per scanner
import sqlite3

con = sqlite3.connect("exam_log.db")
con.row_factory = sqlite3.Row

SQL = """
SELECT scanner,
       date(scheduled_at) AS day,
       COUNT(*) AS exams,
       SUM(COUNT(*)) OVER (
           PARTITION BY scanner ORDER BY date(scheduled_at)
       ) AS running_total,
       RANK() OVER (
           PARTITION BY date(scheduled_at) ORDER BY COUNT(*) DESC
       ) AS rank_that_day
FROM exams
WHERE status = 'Completed'
GROUP BY scanner, date(scheduled_at)
ORDER BY scanner, day;
"""

for row in con.execute(SQL):
    print(f"{row['scanner']:<8}{row['day']}  {row['exams']:>3}"
          f"  total {row['running_total']:>3}  rank {row['rank_that_day']}")`,
        language: "python",
        check: "Each scanner's running_total only ever increases, and rank_that_day restarts at 1 on every new day.",
        hint: "If every running total equals the day's count, the ORDER BY was left out of the OVER clause."
      },
      {
        title: "Add an index and read the query plan",
        goal: "Prove with EXPLAIN QUERY PLAN that SQLite stops scanning the whole exams table.",
        concepts: ["Composite indexes", "EXPLAIN QUERY PLAN", "SCAN vs SEARCH"],
        instructions: [
          "Save as `explain.py`. Query plans are text rows; look for `SCAN exams` before the index and `SEARCH exams` after it.",
          "The index lists columns in the order the query uses them: equality columns first (`protocol_code`, `status`), then the sort column (`scheduled_at`).",
          "An index is not free — every INSERT pays for it. Add it because a query is slow, not because a table is large."
        ],
        code: String.raw`# explain.py — watch a table scan become an index search
import sqlite3

QUERY = """
SELECT accession FROM exams
WHERE protocol_code = ? AND status = 'Completed'
ORDER BY scheduled_at DESC
LIMIT 20
"""

con = sqlite3.connect("exam_log.db")

print("--- before ---")
for row in con.execute("EXPLAIN QUERY PLAN " + QUERY, ("BRAIN_T2_AX",)):
    print(tuple(row))

con.execute("""
    CREATE INDEX IF NOT EXISTS idx_exams_protocol_status
    ON exams(protocol_code, status, scheduled_at)
""")
con.commit()

print("--- after ---")
for row in con.execute("EXPLAIN QUERY PLAN " + QUERY, ("BRAIN_T2_AX",)):
    print(tuple(row))`,
        language: "python",
        check: "The second plan mentions the new index and starts with SEARCH rather than SCAN, with no separate sort step.",
        hint: "If the plan still scans, the index column order does not match the WHERE equality columns followed by the ORDER BY column."
      },
      {
        title: "Create a view and export the summary",
        goal: "Freeze the reporting logic as a view and write it to CSV for people who will never open SQLite.",
        concepts: ["Views", "LEFT JOIN", "CSV export"],
        instructions: [
          "Save as `export.py` and run it last. A view is a stored query, not a copy of the data, so it stays correct as exams are added.",
          "`LEFT JOIN` keeps protocols that have never been scanned, showing 0 instead of dropping the row — those are exactly the protocols worth retiring.",
          "`cursor.description` gives the column names for the CSV header, so the export follows the view if you change it."
        ],
        code: String.raw`# export.py — materialise the reporting view, then write a CSV
import csv
import sqlite3

con = sqlite3.connect("exam_log.db")
con.executescript("""
DROP VIEW IF EXISTS v_protocol_summary;
CREATE VIEW v_protocol_summary AS
SELECT pr.protocol_code,
       pr.description,
       pr.sequence,
       COUNT(e.exam_id) AS exams,
       SUM(e.status = 'Completed') AS completed,
       SUM(e.status = 'No-show') AS no_shows
FROM protocols AS pr
LEFT JOIN exams AS e ON e.protocol_code = pr.protocol_code
GROUP BY pr.protocol_code;
""")

with open("protocol_summary.csv", "w", newline="", encoding="utf-8") as fh:
    writer = csv.writer(fh)
    cursor = con.execute("SELECT * FROM v_protocol_summary ORDER BY exams DESC")
    writer.writerow([column[0] for column in cursor.description])
    writer.writerows(cursor)

con.commit()
print("wrote protocol_summary.csv")`,
        language: "python",
        check: "protocol_summary.csv opens in a spreadsheet with a header row and one row per protocol, including unused ones with 0 exams.",
        hint: "SUM over a LEFT JOIN returns NULL for a protocol with no exams; wrap it in COALESCE if you want a literal 0 in the CSV."
      }
    ],
    extensions: [
      "Add a technologists table and compare throughput per tech per shift.",
      "Derive scanner idle time from the gaps between ended_at and the next started_at.",
      "Load the same data into PostgreSQL and compare the two query plans for step 6."
    ]
  },
  {
    id: "kspace-lab",
    title: "K-Space Filter Lab",
    level: "Intermediate",
    track: "Python · NumPy",
    minutes: 75,
    tagline: "Measure exactly what you lose when you stop sampling the centre of k-space.",
    mriAngle: "K-space decides contrast and detail. Reconstructing a phantom at different centre fractions is the fastest way to make that relationship permanent.",
    outcome: "A script that reconstructs a phantom at any k-space fraction and reports RMSE and SNR for each.",
    topics: ["NumPy", "2D FFT", "k-space", "SNR", "Image metrics"],
    prereqs: ["Python functions and loops", "Basic NumPy array indexing", "numpy and matplotlib installed"],
    steps: [
      {
        title: "Build a phantom from ellipses",
        goal: "Create a synthetic axial slice with a uniform brain, two ventricles and a bright lesion.",
        concepts: ["Coordinate grids", "Boolean masks", "Synthetic data"],
        instructions: [
          "Install the two dependencies once: `python -m pip install numpy matplotlib`.",
          "Save as `kspace.py`. `mgrid` gives every pixel coordinate, so a rotated ellipse is just a quadratic test on shifted coordinates.",
          "Painting with a boolean mask (`img[mask] = value`) overwrites instead of adding, which is how the ventricles stay dark inside the brighter brain."
        ],
        code: String.raw`# kspace.py — a synthetic axial slice
import numpy as np

N = 256


def disk(center, axes, angle=0.0):
    yy, xx = np.mgrid[0:N, 0:N]
    theta = np.deg2rad(angle)
    x = (xx - center[0]) * np.cos(theta) + (yy - center[1]) * np.sin(theta)
    y = -(xx - center[0]) * np.sin(theta) + (yy - center[1]) * np.cos(theta)
    return (x / axes[0]) ** 2 + (y / axes[1]) ** 2 <= 1.0


def phantom():
    img = np.zeros((N, N))
    img[disk((128, 128), (104, 88))] = 0.35          # head
    img[disk((128, 128), (86, 70))] = 0.80           # brain
    img[disk((96, 104), (14, 24), 12)] = 0.20        # left ventricle
    img[disk((160, 104), (14, 24), -12)] = 0.20      # right ventricle
    img[disk((150, 158), (12, 12))] = 1.00           # lesion
    return img


if __name__ == "__main__":
    ref = phantom()
    print(ref.shape, ref.dtype, ref.min(), ref.max())`,
        language: "python",
        check: "The script prints `(256, 256) float64 0.0 1.0`.",
        hint: "If the ventricles vanish, check that you assign with a mask instead of using +=, which would brighten them inside the brain."
      },
      {
        title: "Transform to k-space and add acquisition noise",
        goal: "Take the 2D FFT, centre it for display, and add complex Gaussian noise the way a real acquisition does.",
        concepts: ["fft2 and fftshift", "Complex noise", "Log magnitude"],
        instructions: [
          "Append to `kspace.py`. Real noise is picked up during acquisition, so it enters in k-space, not in the image.",
          "`fftshift` moves the zero-frequency component to the middle. That is only for indexing and display; the data is unchanged.",
          "The centre is orders of magnitude brighter than the edges, so a linear display collapses to a dot. `log1p` compresses that range and brings the outer noise into view."
        ],
        code: String.raw`def kspace(image, noise=0.002, seed=7):
    rng = np.random.default_rng(seed)
    raw = np.fft.fft2(image)
    sigma = noise * np.abs(raw).max()
    field = sigma * (rng.normal(size=raw.shape) + 1j * rng.normal(size=raw.shape))
    return np.fft.fftshift(raw + field)


if __name__ == "__main__":
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    k = kspace(phantom())
    magnitude = np.log1p(np.abs(k))
    print("k-space", k.shape, k.dtype)
    print("log range", round(float(magnitude.min()), 2),
          round(float(magnitude.max()), 2))
    plt.imsave("kspace_log.png", magnitude, cmap="magma")`,
        language: "python",
        check: "kspace_log.png shows a small bright core at the centre fading outward into noise, and the printed dtype is complex128.",
        hint: "If the centre is at the corners of the saved image, fftshift was applied after the save instead of before it."
      },
      {
        title: "Mask k-space to a centre fraction",
        goal: "Keep only a rectangular block of low frequencies and count how much data that leaves.",
        concepts: ["Boolean masks", "Fraction of samples", "Low vs high frequencies"],
        instructions: [
          "Append the two functions. `fraction=0.1` keeps a block one tenth of the width and one tenth of the height, which is 1% of all samples — the same reason partial-Fourier works.",
          "This uses a rectangle. Real sequences often sample an ellipse or a variable-density pattern instead, but the physics of the mask is identical.",
          "The centre is contrast; the outer ring is edge detail. Watch what happens to each as the mask shrinks."
        ],
        code: String.raw`def center_mask(shape, fraction):
    rows, cols = shape
    mask = np.zeros(shape, dtype=bool)
    half_r = int(rows * fraction / 2)
    half_c = int(cols * fraction / 2)
    r0, c0 = rows // 2, cols // 2
    mask[r0 - half_r:r0 + half_r, c0 - half_c:c0 + half_c] = True
    return mask


def reconstruct(k, fraction):
    filtered = k * center_mask(k.shape, fraction)
    image = np.fft.ifft2(np.fft.ifftshift(filtered))
    return np.abs(image)


if __name__ == "__main__":
    for f in (0.05, 0.10, 0.25, 0.50):
        mask = center_mask((N, N), f)
        print(f"fraction {f:>4}: {mask.sum():>6} of {mask.size} samples")`,
        language: "python",
        check: "A fraction of 0.25 reports 4096 of 65536 samples — one sixteenth of k-space.",
        hint: "If the count is not fraction squared times total, one half-width was computed from the wrong axis."
      },
      {
        title: "Reconstruct with an inverse FFT",
        goal: "Invert the filtered k-space and compare it against the original phantom.",
        concepts: ["ifft2", "ifftshift", "Magnitude images"],
        instructions: [
          "The code is already in step 3; now run it and look at the output for a small fraction.",
          "`ifftshift` undoes `fftshift` before the inverse transform, otherwise the image comes back rotated by half its width.",
          "`np.abs` discards the phase. MRI images are displayed as magnitude, which is why a phase error can still look like a clean image."
        ],
        code: String.raw`if __name__ == "__main__":
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    ref = phantom()
    k = kspace(ref)
    recon = reconstruct(k, 0.10)
    print("range", round(float(recon.min()), 4),
          round(float(recon.max()), 4))
    plt.imsave("recon_10pct.png", recon / recon.max(), cmap="gray")`,
        language: "python",
        check: "recon_10pct.png looks like the phantom but soft: the ventricles are smeared, the lesion is dimmer, and the background is no longer perfectly flat.",
        hint: "A doubled or wrapped image means ifftshift was skipped or applied to an already unshifted array."
      },
      {
        title: "Score the result with RMSE and SNR",
        goal: "Turn the visual impression into two numbers you can track across mask sizes.",
        concepts: ["RMSE", "SNR from a background region", "Normalisation"],
        instructions: [
          "Append `metrics`. Normalise the reconstruction by its peak first so the comparison is about structure, not arbitrary scaling.",
          "Signal is the mean of the uniform brain and lesion (reference above 0.75). Noise is the standard deviation of the air outside the head, where a real scan has only noise.",
          "Expect a U-shape, not a straight line: too few samples blur the edges, too many let acquisition noise through. Somewhere in the middle is the best compromise at this noise level."
        ],
        code: String.raw`def metrics(reference, recon):
    peak = recon.max()
    if peak > 0:
        recon = recon / peak
    signal = reference > 0.75
    background = reference < 0.02
    rmse = float(np.sqrt(np.mean((recon - reference) ** 2)))
    snr = float(recon[signal].mean() / recon[background].std())
    return {"rmse": rmse, "snr": snr}


if __name__ == "__main__":
    ref = phantom()
    k = kspace(ref)
    for f in (0.05, 0.10, 0.25, 1.00):
        print(f"keep {f:>4}:", metrics(ref, reconstruct(k, f)))`,
        language: "python",
        check: "At 100% the image is noisiest and SNR is lowest; around 20% you get the lowest RMSE and the highest SNR on this phantom.",
        hint: "If SNR is negative or infinite, the background mask is empty or the reconstruction was never normalised."
      },
      {
        title: "Sweep the mask size and plot the trade-off",
        goal: "Run the reconstruction across six fractions and chart RMSE against samples kept.",
        concepts: ["Loops over parameters", "Plotting with Agg backend", "Interpreting a curve"],
        instructions: [
          "Append `sweep` and run the block. The Agg backend is required on a machine with no display; it writes files instead of opening a window.",
          "RMSE should dip near the middle of the range and rise on both sides: below the dip you are blurring, above it you are adding noise.",
          "Print the SNR column next to the plot as well. The dip is the point: sampling more of k-space is not automatically better once noise is present."
        ],
        code: String.raw`def sweep(reference, k, fractions=(0.05, 0.1, 0.2, 0.4, 0.6, 1.0)):
    rows = []
    for f in fractions:
        score = metrics(reference, reconstruct(k, f))
        rows.append((f, score["rmse"], score["snr"]))
    return rows


if __name__ == "__main__":
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    ref = phantom()
    k = kspace(ref)
    rows = sweep(ref, k)
    for f, rmse, snr in rows:
        print(f"keep {f:>4.2f}  rmse {rmse:.4f}  snr {snr:6.1f}")

    plt.figure(figsize=(5, 3.2))
    plt.plot([r[0] for r in rows], [r[1] for r in rows], marker="o")
    plt.xlabel("centre fraction of k-space kept")
    plt.ylabel("RMSE vs phantom")
    plt.tight_layout()
    plt.savefig("rmse_vs_fraction.png", dpi=150)`,
        language: "python",
        check: "rmse_vs_fraction.png dips to a minimum near 10-20% and climbs toward 1.0, and the printed SNR peaks at that same dip.",
        hint: "A flat curve usually means the mask fraction was never passed into reconstruct, so every run used the same mask."
      },
      {
        title: "Export the before-and-after panel",
        goal: "Save a single figure with the phantom beside three reconstructions for your notes.",
        concepts: ["Matplotlib subplots", "Normalised display", "Communicating results"],
        instructions: [
          "Append `panel` and run it. Each panel is scaled by its own maximum, so differences are structural rather than brightness.",
          "Label panels with the fraction, not just the fraction number — future you will not remember which side was which.",
          "Compare the 5% and 100% panels: contrast is preserved early, edges and small structures go last. That is why a fast sequence can still look diagnostic."
        ],
        code: String.raw`def panel(reference, items, path):
    fig, axes = plt.subplots(1, len(items) + 1,
                             figsize=(3 * (len(items) + 1), 3.2))
    axes[0].imshow(reference, cmap="gray", vmin=0, vmax=1)
    axes[0].set_title("phantom")
    for ax, (fraction, recon) in zip(axes[1:], items):
        ax.imshow(recon / recon.max(), cmap="gray", vmin=0, vmax=1)
        ax.set_title(f"centre {int(fraction * 100)}%")
    for ax in axes:
        ax.axis("off")
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


if __name__ == "__main__":
    ref = phantom()
    k = kspace(ref)
    panel(ref, [(f, reconstruct(k, f)) for f in (0.05, 0.2, 1.0)],
          "recon_panels.png")
    print("wrote recon_panels.png")`,
        language: "python",
        check: "recon_panels.png contains four labelled panels that get progressively sharper from left to right.",
        hint: "If a panel is blank, that reconstruction's maximum was zero; check the mask fraction was not so small it kept no samples."
      }
    ],
    extensions: [
      "Swap the rectangle for an elliptical mask and explain which corners of k-space were never sampled.",
      "Apply a high-pass mask instead and describe why only edges survive.",
      "Window the mask edge with a Hamming taper and compare ringing against the hard-edged version."
    ]
  },
  {
    id: "protocol-audit",
    title: "Protocol Audit Tool",
    level: "Intermediate",
    track: "Python",
    minutes: 60,
    tagline: "Catch a bad protocol export before it reaches the scanner.",
    mriAngle: "Protocols drift: a reused TR, a 12 mm slice, a TE that belongs to another sequence. A small validator catches those before they turn into a repeat scan.",
    outcome: "A command-line validator with pytest coverage that reads a protocol CSV and writes an exceptions report.",
    topics: ["csv module", "dataclasses", "JSON rules", "pytest", "Exit codes"],
    prereqs: ["Python functions and classes", "Comfortable running pip and pytest", "Python 3.10 or newer"],
    steps: [
      {
        title: "Read the protocol export into rows",
        goal: "Load a protocol CSV into a list of dictionaries and confirm the shape of the data.",
        concepts: ["csv.DictReader", "Path handling", "Iterating rows"],
        instructions: [
          "Create a folder `protocol-audit/` and save this as `audit.py`. Add a `protocols.csv` beside it with the columns `code,description,sequence,tr_ms,te_ms,slice_thickness_mm,sar_flag`.",
          "`DictReader` takes column names from the header row, so the code keeps working if a column is reordered.",
          "Always pass `newline=\"\"` when opening CSV files; without it, quoted fields containing line breaks split incorrectly."
        ],
        code: String.raw`# audit.py — read the protocol export
import csv
from pathlib import Path


def load_rows(path):
    with Path(path).open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


if __name__ == "__main__":
    rows = load_rows("protocols.csv")
    print(f"{len(rows)} protocol rows")
    for row in rows[:3]:
        print(row)`,
        language: "python",
        check: "The printed row count matches the CSV and each row is a dict keyed by the header names.",
        hint: "If every value is None, the header row is missing or uses different names than the data columns."
      },
      {
        title: "Parse each row into a dataclass",
        goal: "Convert text fields into a typed Protocol object, turning unparseable numbers into None instead of crashing.",
        concepts: ["dataclasses", "Defensive parsing", "classmethod constructors"],
        instructions: [
          "Append to `audit.py`. `from_row` is a classmethod because it builds the object from raw CSV data rather than from a caller's argument list.",
          "A blank or malformed number becomes `None`. Deciding whether that is a failure belongs to the validator, not the parser.",
          "`row_number` starts at 2 because line 1 is the header — the error report should point at a line a human can find in a spreadsheet."
        ],
        code: String.raw`from dataclasses import dataclass


def maybe_float(value):
    text = (value or "").strip()
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


@dataclass
class Protocol:
    code: str
    description: str
    sequence: str
    tr_ms: float | None
    te_ms: float | None
    slice_thickness_mm: float | None
    sar_flag: str
    row: int = 0

    @classmethod
    def from_row(cls, raw, row_number):
        return cls(
            code=(raw.get("code") or "").strip(),
            description=(raw.get("description") or "").strip(),
            sequence=(raw.get("sequence") or "").strip().upper(),
            tr_ms=maybe_float(raw.get("tr_ms")),
            te_ms=maybe_float(raw.get("te_ms")),
            slice_thickness_mm=maybe_float(raw.get("slice_thickness_mm")),
            sar_flag=(raw.get("sar_flag") or "").strip().lower(),
            row=row_number,
        )`,
        language: "python",
        check: "A row with `te_ms` set to `abc` produces an object whose `te_ms` is None, and the script still runs.",
        hint: "float() accepts '1e3' and ' 42 ', but not '42 ms' — if the export has units in the cells, strip them first."
      },
      {
        title: "Put the limits in a JSON rules file",
        goal: "Keep thresholds out of the code so a lead technologist can edit them without touching Python.",
        concepts: ["JSON configuration", "Separation of data and logic", "Rule shape"],
        instructions: [
          "Save this as `rules.json` beside `audit.py`. Ranges are inclusive and cover plausible clinical values, not just what this export contains.",
          "`required_fields` lists attributes of the dataclass, so the validator can use `getattr` for both required checks and range checks.",
          "`sar_flags` mirrors the scanner's own vocabulary. Anything else is a data-entry problem worth reporting."
        ],
        code: String.raw`{
  "required_fields": ["code", "description", "sequence"],
  "ranges": {
    "tr_ms": {"min": 5, "max": 15000},
    "te_ms": {"min": 1, "max": 300},
    "slice_thickness_mm": {"min": 0.5, "max": 10}
  },
  "sar_flags": ["normal", "first_level", "second_level"]
}`,
        language: "text",
        check: "`python -c \"import json; print(json.load(open('rules.json'))['ranges'])\"` prints the three range rules.",
        hint: "JSON has no comments and no trailing commas; both are the usual cause of a parse error here."
      },
      {
        title: "Validate and collect failures",
        goal: "Write a function that returns every problem with a protocol instead of stopping at the first one.",
        concepts: ["Returning data instead of printing", "Failure records", "Guard clauses"],
        instructions: [
          "Append to `audit.py`. `validate` returns a list of `Failure` objects; nothing is printed here, which is what makes the function testable.",
          "Missing required fields and unusable numbers are separate complaints. A blank TR is reported once, not twice.",
          "Format numbers with `:g` so a failure reads `12 outside 0.5-10` rather than `12.000000 outside 0.5-10`."
        ],
        code: String.raw`@dataclass
class Failure:
    row: int
    code: str
    field: str
    reason: str


def validate(protocol, rules):
    failures = []

    for name in rules["required_fields"]:
        if not getattr(protocol, name):
            failures.append(
                Failure(protocol.row, protocol.code or "?", name, "missing value")
            )

    for name, limits in rules["ranges"].items():
        value = getattr(protocol, name)
        if value is None:
            failures.append(
                Failure(protocol.row, protocol.code, name, "not a number")
            )
        elif not limits["min"] <= value <= limits["max"]:
            failures.append(
                Failure(protocol.row, protocol.code, name,
                        f"{value:g} outside {limits['min']:g}-{limits['max']:g}")
            )

    if protocol.sar_flag not in rules["sar_flags"]:
        failures.append(
            Failure(protocol.row, protocol.code, "sar_flag",
                    f"unknown value {protocol.sar_flag!r}")
        )

    return failures`,
        language: "python",
        check: "Calling validate on a 12 mm slice returns exactly one Failure whose field is slice_thickness_mm.",
        hint: "If an empty TR produces two failures, the range loop is running for a field that the required loop already reported."
      },
      {
        title: "Print a table and write the exceptions CSV",
        goal: "Give the reader a scannable console table and a spreadsheet file for the QA folder.",
        concepts: ["String alignment", "csv.writer", "Report structure"],
        instructions: [
          "Append both functions and a small runner. Column widths in f-strings keep the console table readable without a dependency.",
          "The CSV should contain the same failures in the same order as the console, so two people can discuss the same list.",
          "Report the number of protocols checked alongside the number of problems; a clean audit is information too."
        ],
        code: String.raw`import json


def print_report(failures, total):
    print(f"{total} protocols checked, {len(failures)} problems")
    if not failures:
        return
    print(f"{'row':>4}  {'code':<14}{'field':<20}reason")
    for f in failures:
        print(f"{f.row:>4}  {f.code:<14}{f.field:<20}{f.reason}")


def write_failures(failures, path):
    with Path(path).open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["row", "code", "field", "reason"])
        for f in failures:
            writer.writerow([f.row, f.code, f.field, f.reason])


if __name__ == "__main__":
    rows = load_rows("protocols.csv")
    rules = json.loads(Path("rules.json").read_text(encoding="utf-8"))
    failures = []
    for number, raw in enumerate(rows, start=2):
        failures.extend(validate(Protocol.from_row(raw, number), rules))
    print_report(failures, len(rows))
    write_failures(failures, "exceptions.csv")`,
        language: "python",
        check: "exceptions.csv opens with a header row and one line per problem, in the same order as the console output.",
        hint: "Paths resolve from the working directory, so run the tool from the folder that holds rules.json and the CSVs."
      },
      {
        title: "Lock the behaviour down with pytest",
        goal: "Write four tests that would fail if someone loosened a limit or broke the parser.",
        concepts: ["pytest", "Test fixtures as helpers", "Asserting on structure"],
        instructions: [
          "Install pytest once: `python -m pip install pytest`, then save this as `test_audit.py` beside `audit.py`.",
          "The `make` helper builds a valid protocol and lets each test override one field, so a failing test points at a single decision.",
          "Run `pytest -q` from the project folder. The tests import `audit`, which reads `rules.json` at import time — that is why the working directory matters."
        ],
        code: String.raw`# test_audit.py
from audit import Protocol, validate, load_rows
import json
from pathlib import Path

RULES = json.loads(Path("rules.json").read_text(encoding="utf-8"))


def make(**overrides):
    base = dict(
        code="BRAIN_T2_AX",
        description="Brain T2 axial",
        sequence="FSE",
        tr_ms=4200.0,
        te_ms=96.0,
        slice_thickness_mm=4.0,
        sar_flag="normal",
        row=2,
    )
    base.update(overrides)
    return Protocol(**base)


def test_valid_protocol_passes():
    assert validate(make(), RULES) == []


def test_thick_slices_are_flagged():
    failures = validate(make(slice_thickness_mm=12.0), RULES)
    assert [f.field for f in failures] == ["slice_thickness_mm"]


def test_missing_description_is_flagged():
    failures = validate(make(description=""), RULES)
    assert "missing value" in failures[0].reason


def test_unparseable_tr_is_reported_once():
    failures = validate(make(tr_ms=None), RULES)
    assert len(failures) == 1
    assert failures[0].field == "tr_ms"`,
        language: "python",
        check: "`pytest -q` reports four passing tests.",
        hint: "If imports fail, run pytest from the folder containing audit.py rather than from its parent."
      },
      {
        title: "Wire up the CLI and its exit code",
        goal: "Turn the script into a tool a scheduled job can run: arguments in, exit code out.",
        concepts: ["argparse", "sys.exit / SystemExit", "Automation contract"],
        instructions: [
          "Replace the `if __name__ == \"__main__\"` block at the bottom of `audit.py` with this one. `main` returns an integer so tests could call it directly.",
          "Exit code 1 on any failure is what lets a CI job or a cron script notice the problem without parsing stdout.",
          "Run it against a deliberately broken CSV and confirm `echo $?` prints 1, then against a clean one and confirm 0."
        ],
        code: String.raw`import argparse


def main(argv=None):
    parser = argparse.ArgumentParser(description="Audit MRI protocol exports")
    parser.add_argument("csv_path", nargs="?", default="protocols.csv")
    parser.add_argument("--out", default="exceptions.csv")
    args = parser.parse_args(argv)

    rows = load_rows(args.csv_path)
    rules = json.loads(Path("rules.json").read_text(encoding="utf-8"))

    failures = []
    for number, raw in enumerate(rows, start=2):
        failures.extend(validate(Protocol.from_row(raw, number), rules))

    print_report(failures, len(rows))
    write_failures(failures, args.out)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())`,
        language: "python",
        check: "`python audit.py protocols.csv; echo $?` prints the report and the exit status, 0 or 1, matching whether problems were found.",
        hint: "`raise SystemExit(main())` passes the return value to the shell; calling `sys.exit` inside main would make it impossible to test."
      }
    ],
    extensions: [
      "Emit a Markdown report you can paste into a weekly QA note.",
      "Add per-sequence rules so TR limits differ for spin echo and gradient echo.",
      "Run the audit from a pre-commit hook or a scheduled CI job and fail the build on violations."
    ]
  }
);
