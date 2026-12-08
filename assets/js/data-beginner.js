// Beginner projects — SEQ//LAB
window.MRI_PROJECTS = window.MRI_PROJECTS || [];
window.MRI_PROJECTS.push(
  {
    id: "dicom-sorter",
    title: "DICOM Series Sorter",
    level: "Beginner",
    track: "Python",
    minutes: 45,
    tagline: "Turn a flat folder of exported DICOM files into one tidy folder per series.",
    mriAngle:
      "Every PACS export lands as a pile of files named IM_0001, IM_0002 and so on. Before you can review or archive a study you need it split back into localizer, T1, T2 and post-contrast series.",
    outcome:
      "A command-line tool that reads headers, groups instances by series and copies them into readable folders, with a dry-run mode.",
    topics: ["File I/O", "pydicom", "Dicts", "pathlib", "CLI"],
    prereqs: ["Python functions and loops", "A folder of DICOM files from any MRI export"],
    steps: [
      {
        title: "Read one header",
        goal: "Install pydicom and print the tags that decide where a file belongs.",
        concepts: ["DICOM header", "pydicom", "Path"],
        instructions: [
          "Create a project folder and install the library: `python -m pip install pydicom`.",
          "Copy a handful of DICOM files into `study/`. Any exam export works and you do not need the pixel data.",
          "Read a single file with `stop_before_pixels=True`. The header alone carries the study, series and instance identity.",
        ],
        code: String.raw`# sort_series.py
from pathlib import Path

import pydicom


def read_header(path: Path) -> pydicom.dataset.Dataset:
    """Read the metadata of one DICOM file and skip the pixels."""
    return pydicom.dcmread(path, stop_before_pixels=True)


if __name__ == "__main__":
    header = read_header(Path("study") / "IM_0001")
    print("Patient ID :", header.get("PatientID", "missing"))
    print("Study UID  :", header.get("StudyInstanceUID", "missing"))
    print("Series     :", header.get("SeriesNumber", "?"),
          header.get("SeriesDescription", ""))
    print("Instance   :", header.get("InstanceNumber", "?"))`,
        language: "python",
        check:
          "Running the file prints four lines with your exam's PatientID, a long dotted StudyInstanceUID, and a series number with a description.",
        hint:
          "If pydicom raises InvalidDicomError, the file is probably a JPEG preview or a README from the export, not a DICOM instance.",
      },
      {
        title: "Walk the folder without crashing",
        goal: "Collect every readable DICOM file under a root folder and ignore everything else.",
        concepts: ["Path.rglob", "Exceptions", "Generators"],
        instructions: [
          "A real export mixes DICOM files with viewer folders, thumbnails and text files, so filter on whether the file parses, not on its extension.",
          "A generator yields one file at a time, which keeps memory flat on a 2,000-instance study.",
          "Tag membership is explicit: `\"SeriesNumber\" in ds` is true only when the header actually contains it.",
        ],
        code: String.raw`def iter_dicom_files(root: Path):
    """Yield (path, header) for every readable DICOM file under root."""
    for path in sorted(Path(root).rglob("*")):
        if not path.is_file():
            continue
        try:
            header = pydicom.dcmread(path, stop_before_pixels=True)
        except Exception:
            continue  # not DICOM: skip quietly, the export is full of these
        if "StudyInstanceUID" not in header or "SeriesNumber" not in header:
            continue
        yield path, header


if __name__ == "__main__":
    count = 0
    for path, header in iter_dicom_files(Path("study")):
        count += 1
        print(path.name, header.get("SeriesNumber"), header.get("SeriesDescription"))
    print(f"{count} DICOM files found")`,
        language: "python",
        check:
          "The script lists only real DICOM files and the final count is lower than the total number of files in the export.",
        hint:
          "Catching a broad exception is deliberate here: one corrupt file should not stop a whole study from being sorted.",
      },
      {
        title: "Group instances into series",
        goal: "Build one group per study and series number, with instances in slice order.",
        concepts: ["defaultdict", "Composite keys", "Sorting"],
        instructions: [
          "One study holds several series; `SeriesNumber` is unique inside a study, so the pair `(StudyInstanceUID, SeriesNumber)` is the key.",
          "Keep the description and the instance list together in a small record so later steps do not re-read headers.",
          "Sort by `InstanceNumber`, not by filename, because export names are not guaranteed to match slice order.",
        ],
        code: String.raw`from collections import defaultdict


def group_series(root: Path):
    """Map (study_uid, series_number) -> {description, files}."""
    groups = defaultdict(lambda: {"description": "", "files": []})
    for path, header in iter_dicom_files(root):
        key = (str(header.StudyInstanceUID), int(header.SeriesNumber))
        entry = groups[key]
        entry["description"] = str(header.get("SeriesDescription", ""))
        entry["files"].append((int(header.get("InstanceNumber", 0)), path))
    for entry in groups.values():
        entry["files"].sort()  # by instance number, then path
    return groups


if __name__ == "__main__":
    groups = group_series(Path("study"))
    for (study_uid, number), entry in sorted(groups.items()):
        print(f"series {number:02d}  {entry['description']:<24} {len(entry['files'])} files")`,
        language: "python",
        check:
          "You see one line per series with a plausible file count, and the counts add up to the number of DICOM files found in the previous step.",
        hint:
          "If two series collide on the same number, the study was exported from two studies with the same UID suffix; keep the full UID in the key.",
      },
      {
        title: "Build safe destination paths",
        goal: "Turn a series into a readable folder name that no operating system will reject.",
        concepts: ["String sanitising", "pathlib", "Name collisions"],
        instructions: [
          "`SeriesDescription` is free text from the technologist, so it can contain spaces, slashes, colons and accents.",
          "Replace anything outside letters, digits, dot, dash and underscore, then cap the length. A blank description needs a fallback.",
          "Prefix the folder with the zero-padded series number so folders sort in console order.",
        ],
        code: String.raw`import re


def safe_name(text: str, fallback: str = "series") -> str:
    """Keep a folder name readable and legal on Windows, macOS and Linux."""
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", text).strip("._")
    return cleaned[:60] or fallback


def destination_for(out: Path, key, entry) -> Path:
    study_uid, series_number = key
    study_folder = "study_" + safe_name(study_uid.split(".")[-1], "unknown")
    series_folder = f"{series_number:02d}_{safe_name(entry['description'])}"
    return Path(out) / study_folder / series_folder


if __name__ == "__main__":
    entry = {"description": "T1 SAG 3D +C", "files": []}
    print(destination_for(Path("sorted"), ("1.2.840.113619.2.55.7", 4), entry))`,
        language: "python",
        check:
          "The printed path ends with `study_7/04_T1_SAG_3D_C`, with the plus sign and spaces replaced and the series number padded.",
        hint:
          "Strip leading dots as well as trailing ones: a name that starts with a dot becomes a hidden folder on macOS and Linux.",
      },
      {
        title: "Plan first, then copy",
        goal: "Separate deciding the destinations from touching the disk so a dry run is free.",
        concepts: ["Pure functions", "shutil.copy2", "mkdir(parents=True)"],
        instructions: [
          "`plan()` returns a list of source and destination pairs without copying anything. That list is what a dry run prints.",
          "`copy_files()` creates each parent folder once and copies the bytes. `copy2` keeps timestamps, which helps when you audit an export.",
          "Number the destination files 001, 002, 003 so the slice order survives the copy.",
        ],
        code: String.raw`import shutil


def plan(groups, out: Path):
    jobs = []
    for key, entry in groups.items():
        folder = destination_for(out, key, entry)
        for position, (_, path) in enumerate(entry["files"], start=1):
            suffix = path.suffix or ".dcm"
            jobs.append((path, folder / f"{position:03d}{suffix}"))
    return jobs


def copy_files(jobs, dry_run: bool = False) -> int:
    if dry_run:
        for source, target in jobs:
            print(f"{source} -> {target}")
        return 0
    for source, target in jobs:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    return len(jobs)`,
        language: "python",
        check:
          "A dry run prints each source and destination pair and the `sorted/` folder is still empty afterwards.",
        hint:
          "DICOM exports often have no file extension at all, which is why the fallback suffix is `.dcm` and not an empty string.",
      },
      {
        title: "Print a summary table",
        goal: "Give the reader a count per series and a total they can compare with the scanner worklist.",
        concepts: ["String formatting", "Alignment", "Totals"],
        instructions: [
          "Format columns with `:<44` for left text and `:>6` for right-aligned numbers so the table lines up in any terminal.",
          "Return the total from the function instead of printing it, so later code can decide whether the sort found anything.",
          "Truncate long descriptions instead of letting them push the counts off the screen.",
        ],
        code: String.raw`def summary(groups) -> int:
    print(f"{'series':<44}{'files':>6}")
    print("-" * 50)
    total = 0
    for (_, number), entry in sorted(groups.items()):
        label = f"{number:02d} {entry['description']}".strip()[:44]
        count = len(entry["files"])
        print(f"{label:<44}{count:>6}")
        total += count
    print("-" * 50)
    print(f"{'TOTAL':<44}{total:>6}")
    return total`,
        language: "python",
        check:
          "The table has a header, one row per series and a TOTAL row whose number matches the DICOM files found in step 2.",
        hint:
          "If descriptions are getting cut off, widen the label column and the rule line together so they stay aligned.",
      },
      {
        title: "Add a command-line interface",
        goal: "Wrap the pipeline in argparse with source, output and dry-run options.",
        concepts: ["argparse", "type=Path", "Exit codes"],
        instructions: [
          "Positional `source` is required; `--out` defaults to `./sorted`; `--dry-run` is a plain flag.",
          "Use `type=Path` so you get Path objects without converting by hand.",
          "Return a non-zero exit code when nothing was found, so the tool can be used in a shell script.",
        ],
        code: String.raw`import argparse


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Copy a DICOM export into one folder per series."
    )
    parser.add_argument("source", type=Path, help="folder with the export")
    parser.add_argument("--out", type=Path, default=Path("sorted"),
                        help="destination folder (default: ./sorted)")
    parser.add_argument("--dry-run", action="store_true",
                        help="print the plan and copy nothing")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    groups = group_series(args.source)
    total = summary(groups)
    if total == 0:
        print("No DICOM files found. Check the folder and the export format.")
        return 1
    jobs = plan(groups, args.out)
    copied = copy_files(jobs, dry_run=args.dry_run)
    verb = "Would copy" if args.dry_run else "Copied"
    print(f"{verb} {copied} files into {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())`,
        language: "python",
        check:
          "`python sort_series.py --help` lists the source, `--out` and `--dry-run` options, and running with a bad path exits with code 1.",
        hint:
          "Test the exit code with `echo $?` on macOS or Linux, or `echo %ERRORLEVEL%` in cmd on Windows.",
      },
      {
        title: "Dry run, then run it for real",
        goal: "Do one dry run on the whole exam, check the plan, then copy and verify.",
        concepts: ["Dry runs", "Verification", "Extending the tool"],
        instructions: [
          "Dry run first: `python sort_series.py study --dry-run` prints every source to destination pair and writes nothing.",
          "Compare the summary total with the number of instances your viewer reports for that exam before you copy anything.",
          "Then run `python sort_series.py study --out sorted` and confirm one folder per series, with files numbered 001, 002, 003 in slice order.",
        ],
        code: String.raw`python -m pip install pydicom
python sort_series.py study --dry-run
python sort_series.py study --out sorted

find sorted -maxdepth 2 -type d
ls sorted/study_*/01_* | head`,
        language: "bash",
        check:
          "After the real run, `find` shows one study folder per study and one series folder per series, and each series folder holds the expected number of files.",
        hint:
          "If the totals disagree, re-read the summary: a series split across two folders means the key needs SeriesInstanceUID added to it.",
      },
    ],
    extensions: [
      "Add PatientID and StudyDescription to the folder name so the archive is readable without opening a viewer.",
      "Write the summary as CSV so the list can be attached to the exam record.",
      "Detect duplicate SOPInstanceUIDs and report them instead of copying the same slice twice.",
      "Add a `--move` flag that uses shutil.move, and refuse to run unless --dry-run was used first.",
    ],
  },
  {
    id: "parameter-calc",
    title: "Protocol Parameter Calculator",
    level: "Beginner",
    track: "Python",
    minutes: 40,
    tagline: "Compute scan time, voxel volume and receiver bandwidth from protocol parameters.",
    mriAngle:
      "When a patient cannot hold still, the first question is how long the sequence takes and how much you can trade resolution for time. Doing that arithmetic by hand is where errors creep into the protocol.",
    outcome:
      "A standard-library CLI that prints scan time, voxel volume and bandwidth for preset protocols, with overrides and self-tests.",
    topics: ["Functions", "Dicts", "argparse", "Unit maths", "Asserts"],
    prereqs: ["Python functions and f-strings", "Basic MRI parameters: TR, matrix, NSA, turbo factor"],
    steps: [
      {
        title: "Two functions, one file",
        goal: "Encode the scan-time formula and a duration formatter in a single module.",
        concepts: ["Pure functions", "Validation", "divmod"],
        instructions: [
          "For a 2D sequence the acquisition time is TR x phase-encoding steps x NSA / turbo factor. Keep it in milliseconds and divide at the end.",
          "Validate inputs and raise `ValueError` rather than returning a silent zero.",
          "`divmod` splits total seconds into minutes and seconds in one call, and `:02d` pads the seconds.",
        ],
        code: String.raw`# protocol_calc.py
"""Protocol maths for a routine MRI list, in plain Python."""


def scan_time_seconds(tr_ms: float, phase_steps: int,
                      nsa: int = 1, turbo: int = 1) -> float:
    """2D acquisition time: TR x phase steps x NSA / turbo factor."""
    if tr_ms <= 0 or phase_steps <= 0:
        raise ValueError("TR and phase steps must be positive")
    if nsa < 1 or turbo < 1:
        raise ValueError("NSA and turbo factor must be at least 1")
    return tr_ms * phase_steps * nsa / turbo / 1000


def format_duration(seconds: float) -> str:
    """80.0 -> '1m 20s', the way a scanner console shows it."""
    total = int(round(seconds))
    minutes, secs = divmod(total, 60)
    return f"{minutes}m {secs:02d}s"


if __name__ == "__main__":
    print(format_duration(scan_time_seconds(4000, 320, 1, 16)))`,
        language: "python",
        check:
          "The script prints `1m 20s`: TR 4000 ms over 320 phase steps with a turbo factor of 16 takes 80 seconds.",
        hint:
          "Turbo factor only applies to fast spin echo. For a gradient echo sequence leave the default of 1.",
      },
      {
        title: "Describe protocols as data",
        goal: "Store a few real protocols as dicts instead of scattering numbers through the code.",
        concepts: ["Dicts", "Tuples", "Presets"],
        instructions: [
          "Each preset is a dict with TR, TE, NSA, turbo factor, matrix, FOV, slice thickness and bandwidth per pixel.",
          "Write the matrix as `(frequency, phase)` so the tuple order is explicit at the point of use.",
          "These are plausible routine values, not clinical recommendations: the point is the arithmetic, not the protocol.",
        ],
        code: String.raw`PROTOCOLS = {
    "brain_t1_sag": {
        "tr_ms": 500, "te_ms": 12, "nsa": 2, "turbo": 1,
        "matrix": (256, 224), "fov_mm": (240, 210), "slice_mm": 4.0,
        "bw_hz_px": 130,
    },
    "brain_t2_tse": {
        "tr_ms": 4000, "te_ms": 90, "nsa": 1, "turbo": 16,
        "matrix": (320, 256), "fov_mm": (240, 192), "slice_mm": 4.0,
        "bw_hz_px": 200,
    },
    "spine_t1_sag": {
        "tr_ms": 600, "te_ms": 11, "nsa": 3, "turbo": 2,
        "matrix": (320, 256), "fov_mm": (300, 240), "slice_mm": 3.0,
        "bw_hz_px": 180,
    },
}`,
        language: "python",
        check:
          "`len(PROTOCOLS)` is 3 and `PROTOCOLS[\"brain_t2_tse\"][\"matrix\"]` returns the tuple `(320, 256)`.",
        hint:
          "Keep every preset the same shape; one missing key turns into a KeyError three functions later.",
      },
      {
        title: "Scan time for a preset",
        goal: "Read the phase-encoding count from the matrix and return a labelled result.",
        concepts: ["Unpacking", "Function composition"],
        instructions: [
          "Phase encoding runs along `matrix[1]`, so that is the multiplier in the formula.",
          "Return both the raw seconds and the formatted label so the CLI and the table do not format differently.",
          "A dict return is easier to extend than a growing tuple.",
        ],
        code: String.raw`def describe(protocol: dict) -> dict:
    frequency, phase = protocol["matrix"]
    seconds = scan_time_seconds(
        protocol["tr_ms"], phase, protocol["nsa"], protocol["turbo"]
    )
    return {
        "seconds": seconds,
        "label": format_duration(seconds),
        "phase_steps": phase,
        "frequency_steps": frequency,
    }


if __name__ == "__main__":
    for name, protocol in PROTOCOLS.items():
        print(f"{name:<14} {describe(protocol)['label']:>8}")`,
        language: "python",
        check:
          "`brain_t2_tse` prints `1m 04s` (4000 ms x 256 / 16) and `spine_t1_sag` prints `3m 50s` (600 ms x 256 x 3 / 2).",
        hint:
          "Spine T1 with 3 averages and turbo 2 is slow on purpose: doubling NSA doubles time, doubling turbo halves it.",
      },
      {
        title: "Voxel volume and receiver bandwidth",
        goal: "Compute the two numbers that trade image quality for time.",
        concepts: ["Geometry maths", "SNR intuition"],
        instructions: [
          "Pixel size is FOV divided by matrix in each direction; voxel volume is pixel area times slice thickness.",
          "Bandwidth per pixel times the number of frequency-encoding samples gives the total receiver bandwidth in Hz.",
          "Smaller voxels and wider bandwidth both reduce SNR, which is why a fine 3D scan looks grainier than a thick 2D slice at the same averages.",
        ],
        code: String.raw`def voxel_volume_mm3(fov_mm, matrix, slice_mm: float) -> float:
    """Pixel area x slice thickness, in cubic millimetres."""
    px = fov_mm[0] / matrix[0]
    py = fov_mm[1] / matrix[1]
    return px * py * slice_mm


def total_bandwidth_hz(bw_hz_px: float, frequency_steps: int) -> float:
    """The console shows Hz/pixel; the receiver spends it across the readout."""
    return bw_hz_px * frequency_steps


if __name__ == "__main__":
    protocol = PROTOCOLS["brain_t1_sag"]
    print("voxel mm3 :", round(voxel_volume_mm3(
        protocol["fov_mm"], protocol["matrix"], protocol["slice_mm"]), 3))
    print("total Hz  :", total_bandwidth_hz(
        protocol["bw_hz_px"], protocol["matrix"][0]))`,
        language: "python",
        check:
          "The two lines print about `3.516` mm3 and `33280` Hz for the T1 sagittal preset.",
        hint:
          "Keep units in the name: `voxel_volume_mm3` cannot be confused with a pixel size the way `voxel` can.",
      },
      {
        title: "A command-line entry point",
        goal: "Pick a preset and override NSA or turbo factor from the shell.",
        concepts: ["argparse", "Optional overrides", "Copying dicts"],
        instructions: [
          "Copy the preset with `dict(...)` before overriding it, otherwise `--nsa 2` permanently edits the module-level dict in this process.",
          "`choices=sorted(PROTOCOLS)` gives you free validation and a helpful error listing the valid names.",
          "Only override when the flag was actually given; `args.nsa` is `None` when the flag is absent.",
        ],
        code: String.raw`import argparse


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Scan time and geometry for one protocol preset."
    )
    parser.add_argument("protocol", choices=sorted(PROTOCOLS), help="preset name")
    parser.add_argument("--nsa", type=int, help="override averages")
    parser.add_argument("--turbo", type=int,
                        help="override turbo factor / echo train length")
    return parser


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    protocol = dict(PROTOCOLS[args.protocol])
    if args.nsa is not None:
        protocol["nsa"] = args.nsa
    if args.turbo is not None:
        protocol["turbo"] = args.turbo
    result = describe(protocol)
    print(f"{args.protocol:<14} {result['label']:>8}   {result['seconds']:.1f} s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())`,
        language: "python",
        check:
          "`python protocol_calc.py brain_t2_tse --nsa 2` prints `2m 08s`, exactly double the one-average time.",
        hint:
          "A negative or zero NSA should fail loudly; relax the validation later only if you have a reason.",
      },
      {
        title: "One table for the whole list",
        goal: "Print every preset with its time, voxel size and bandwidth in aligned columns.",
        concepts: ["Column widths", "max", "Table formatting"],
        instructions: [
          "Build rows as tuples of already-formatted strings, then compute each column width from the header and the rows.",
          "Use a list inside `max` so the header alone is enough when there is only one row.",
          "Keep number formatting in the row builder, not in `print_table`, so the table stays reusable.",
        ],
        code: String.raw`HEADERS = ("protocol", "TR ms", "matrix", "NSA", "turbo",
           "time", "voxel mm3", "BW Hz")


def rows_for_table():
    rows = []
    for name, protocol in PROTOCOLS.items():
        frequency, phase = protocol["matrix"]
        seconds = scan_time_seconds(
            protocol["tr_ms"], phase, protocol["nsa"], protocol["turbo"]
        )
        voxel = voxel_volume_mm3(
            protocol["fov_mm"], protocol["matrix"], protocol["slice_mm"]
        )
        rows.append((
            name,
            f"{protocol['tr_ms']:.0f}",
            f"{frequency}x{phase}",
            str(protocol["nsa"]),
            str(protocol["turbo"]),
            format_duration(seconds),
            f"{voxel:.2f}",
            f"{total_bandwidth_hz(protocol['bw_hz_px'], frequency):.0f}",
        ))
    return rows


def print_table(rows, headers=HEADERS) -> None:
    widths = [max([len(headers[i])] + [len(row[i]) for row in rows])
              for i in range(len(headers))]
    line = "  ".join(header.ljust(width) for header, width in zip(headers, widths))
    print(line)
    print("-" * len(line))
    for row in rows:
        print("  ".join(cell.ljust(width) for cell, width in zip(row, widths)))


if __name__ == "__main__":
    print_table(rows_for_table())`,
        language: "python",
        check:
          "Every column is aligned under its header and the scan-time column reads `3m 44s`, `1m 04s` and `3m 50s`.",
        hint:
          "If the rule line is shorter than the table, you built it from a different string than the header row.",
      },
      {
        title: "Lock the maths down with asserts",
        goal: "Turn the numbers you already verified into tests that fail when a formula changes.",
        concepts: ["assert", "Floating point", "Self-tests"],
        instructions: [
          "Plain `assert` is enough for a script this size; `pytest` becomes worth it once there are many files.",
          "Compare floats with `round` or a tolerance, never with `==` on a value that came out of a division.",
          "Wire the checks behind a `--self-test` flag so they run without a separate test runner, and remember `python -O` strips asserts.",
          "Replace `build_parser` and `main` with the versions below: making `protocol` optional is what lets `--table` run on its own.",
        ],
        code: String.raw`def self_test() -> None:
    assert scan_time_seconds(4000, 320, 1, 16) == 80.0
    assert format_duration(80) == "1m 20s"
    assert format_duration(64.4) == "1m 04s"
    assert round(voxel_volume_mm3((240, 210), (256, 224), 4.0), 4) == 3.5156
    assert total_bandwidth_hz(130, 256) == 33280
    assert scan_time_seconds(500, 224, 2, 1) == 224.0
    print("6 checks passed")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Scan time and geometry for one protocol preset."
    )
    parser.add_argument("protocol", nargs="?", choices=sorted(PROTOCOLS))
    parser.add_argument("--nsa", type=int, help="override averages")
    parser.add_argument("--turbo", type=int, help="override turbo factor")
    parser.add_argument("--table", action="store_true",
                        help="print every preset as one table")
    parser.add_argument("--self-test", action="store_true",
                        help="run the built-in checks and exit")
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.self_test:
        self_test()
        return 0
    if args.table:
        print_table(rows_for_table())
        return 0
    if not args.protocol:
        parser.error("give a protocol name, or use --table / --self-test")
    protocol = dict(PROTOCOLS[args.protocol])
    if args.nsa is not None:
        protocol["nsa"] = args.nsa
    if args.turbo is not None:
        protocol["turbo"] = args.turbo
    print(args.protocol, format_duration(describe(protocol)["seconds"]))
    return 0`,
        language: "python",
        check:
          "`python protocol_calc.py --self-test` prints `6 checks passed`, and `--table` prints the aligned table without asking for a protocol name.",
        hint:
          "With `nargs=\"?\"` a missing name becomes `None`, so the explicit `parser.error` is what still gives a helpful message.",
      },
    ],
    extensions: [
      "Add 3D sequences: multiply by the number of partitions and count phase-encoding steps on two axes.",
      "Read presets from a JSON or CSV file instead of a dict in the source.",
      "Add a `--fast` flag that halves phase resolution and reports the time saved.",
      "Print the Ernst angle for a given TR and T1 so flip angle is covered too.",
    ],
  },
  {
    id: "scan-queue",
    title: "Scanner Queue Simulator",
    level: "Beginner",
    track: "Python",
    minutes: 50,
    tagline: "Simulate a morning list, measure waiting times, then let urgent cases jump the queue.",
    mriAngle:
      "A morning list is a scheduling problem: patients arrive at different times, exams take different table times, and an inpatient with a suspected cord compression cannot wait behind three routine knees.",
    outcome:
      "A discrete-event simulation that prints a start and end time per case and compares first-come-first-served against urgent-first.",
    topics: ["Queues", "dataclasses", "heapq", "Statistics", "Simulation"],
    prereqs: ["Python classes and dataclasses", "Basic list and dict operations"],
    steps: [
      {
        title: "Model a case",
        goal: "Describe a patient and a morning list as data, not as print statements.",
        concepts: ["dataclass", "Fields with defaults", "Sample data"],
        instructions: [
          "Arrival time is minutes after 08:00, which keeps the clock an integer.",
          "Duration is table time for the protocol, not the appointment slot.",
          "`urgent: bool = False` must come last in the field list because it has a default.",
        ],
        code: String.raw`# queue_sim.py
from collections import deque
from dataclasses import dataclass


@dataclass
class Patient:
    label: str
    arrival_min: int
    duration_min: int
    urgent: bool = False


MORNING = [
    Patient("knee routine", 0, 35),
    Patient("lumbar spine", 10, 40, urgent=True),
    Patient("brain routine", 15, 45),
    Patient("shoulder", 25, 30),
    Patient("liver dynamic", 30, 50, urgent=True),
    Patient("ankle", 45, 25),
]


if __name__ == "__main__":
    for patient in MORNING:
        print(patient)
    print("total table time:", sum(p.duration_min for p in MORNING), "min")`,
        language: "python",
        check:
          "The script prints each Patient with its fields and a total table time of 225 minutes, which is longer than the 45-minute arrival window.",
        hint:
          "Total table time above the arrival span is exactly why a queue forms; if it were shorter, everyone would start on arrival.",
      },
      {
        title: "First in, first out",
        goal: "Run the list in arrival order and record when each exam actually starts.",
        concepts: ["deque", "Simulation clock", "max"],
        instructions: [
          "Sort by arrival first: `deque` only preserves the order you give it.",
          "`start = max(clock, arrival)` is the whole trick. If the scanner is free the case starts on arrival; if not, it starts when the previous exam ends.",
          "Advance the clock by the duration and store the start time, not just the patient.",
        ],
        code: String.raw`def simulate_fifo(patients):
    """Scan in arrival order, one exam at a time."""
    queue = deque(sorted(patients, key=lambda p: p.arrival_min))
    clock = 0
    timeline = []
    while queue:
        patient = queue.popleft()
        start = max(clock, patient.arrival_min)  # scanner idles if nobody waits
        clock = start + patient.duration_min
        timeline.append((start, patient))
    return timeline


if __name__ == "__main__":
    for start, patient in simulate_fifo(MORNING):
        print(f"{start:>3} min  {patient.label:<16} {patient.duration_min} min")`,
        language: "python",
        check:
          "The first case starts at 0, the second at 35, and every start equals the previous start plus its duration.",
        hint:
          "Print the end time as well for the next step; it makes a mis-ordered list obvious.",
      },
      {
        title: "Measure the wait",
        goal: "Turn the timeline into average, median and longest waiting time.",
        concepts: ["List comprehensions", "statistics.mean", "median"],
        instructions: [
          "Waiting time is start minus arrival for each case. It cannot be negative in this model.",
          "Average hides a single bad outlier, so report the median and the maximum next to it.",
          "Return a dict so the report function and the comparison function share one shape.",
        ],
        code: String.raw`from statistics import mean, median


def wait_minutes(timeline):
    return [start - patient.arrival_min for start, patient in timeline]


def wait_report(timeline) -> dict:
    waits = wait_minutes(timeline)
    if not waits:
        return {"count": 0, "average": 0.0, "median": 0, "longest": 0, "total": 0}
    return {
        "count": len(waits),
        "average": round(mean(waits), 1),
        "median": median(waits),
        "longest": max(waits),
        "total": sum(waits),
    }


if __name__ == "__main__":
    print(wait_report(simulate_fifo(MORNING)))`,
        language: "python",
        check:
          "The printed dict has six cases, and the longest wait is positive because the list is longer than the arrival window.",
        hint:
          "Median of an even-length list averages the two middle values, which is why it can end in `.5`.",
      },
      {
        title: "Let urgent cases go first",
        goal: "Admit arrivals into a waiting room and pick the most urgent case with a heap.",
        concepts: ["heapq", "Priority tuples", "Tie-breaking"],
        instructions: [
          "A heap returns the smallest tuple. Use priority 0 for urgent and 1 for routine, then arrival time, then an insertion counter so two identical cases never get compared.",
          "Admit everyone whose arrival time is at or before the clock, then pop one case. That is a real waiting room rather than a sorted list.",
          "If nobody has arrived yet, the scanner idles and the clock jumps to the next arrival.",
        ],
        code: String.raw`import heapq


def simulate_priority(patients):
    """Urgent cases jump ahead of everyone already waiting."""
    arrivals = sorted(patients, key=lambda p: p.arrival_min)
    queue = []
    clock = 0
    index = 0
    sequence = 0
    timeline = []
    while index < len(arrivals) or queue:
        while index < len(arrivals) and arrivals[index].arrival_min <= clock:
            patient = arrivals[index]
            rank = 0 if patient.urgent else 1
            heapq.heappush(queue, (rank, patient.arrival_min, sequence, patient))
            index += 1
            sequence += 1
        if not queue:
            clock = arrivals[index].arrival_min  # idle until the next arrival
            continue
        _, _, _, patient = heapq.heappop(queue)
        start = clock
        clock += patient.duration_min
        timeline.append((start, patient))
    return timeline`,
        language: "python",
        check:
          "The urgent liver case starts at 75 minutes, ahead of the brain and shoulder cases that arrived earlier, and total table time stays 225 minutes.",
        hint:
          "The patient object is never compared because the earlier tuple elements always differ; that is what the counter guarantees.",
      },
      {
        title: "Print a morning report",
        goal: "Show clock times, wait per case and an urgent marker in one readable table.",
        concepts: ["Clock arithmetic", "Alignment", "Reporting"],
        instructions: [
          "Convert minutes after 08:00 to a wall clock with `divmod(8 * 60 + minutes, 60)`.",
          "Print end time as well as start time so the list can be checked against the appointment sheet.",
          "Mark urgent cases in the row rather than adding a separate section.",
        ],
        code: String.raw`def clock_label(minutes: int) -> str:
    hour, minute = divmod(8 * 60 + minutes, 60)
    return f"{hour:02d}:{minute:02d}"


def print_schedule(timeline, title: str) -> None:
    print(title)
    print(f"{'start':<7}{'end':<7}{'wait':>5}  case")
    for start, patient in timeline:
        end = start + patient.duration_min
        wait = start - patient.arrival_min
        tag = "  *urgent" if patient.urgent else ""
        print(f"{clock_label(start):<7}{clock_label(end):<7}{wait:>4}m  "
              f"{patient.label}{tag}")


if __name__ == "__main__":
    print_schedule(simulate_fifo(MORNING), "Morning list - arrival order")`,
        language: "python",
        check:
          "The first row is 08:00 to 08:35 with a wait of 0m, and the last exam ends before 12:00 for the sample list.",
        hint:
          "225 minutes of table time from 08:00 ends at 11:45, so a later finish means a duration or a start was double-counted.",
      },
      {
        title: "Compare the two policies",
        goal: "Run both simulations on the same list and compare the wait statistics.",
        concepts: ["Refactoring", "Comparison", "Fairness"],
        instructions: [
          "Both simulations take the same list and return the same shape, so comparison is a loop over two calls.",
          "Urgent-first does not reduce total table time or the sum of waits; it moves waiting from urgent cases to routine ones.",
          "Report average, median and longest together so the trade-off is visible.",
        ],
        code: String.raw`def compare(patients) -> None:
    runs = (
        ("FIFO (arrival order)", simulate_fifo(patients)),
        ("urgent first", simulate_priority(patients)),
    )
    print(f"{'policy':<22}{'avg':>6}{'median':>8}{'longest':>9}")
    for label, timeline in runs:
        report = wait_report(timeline)
        print(f"{label:<22}{report['average']:>6}"
              f"{report['median']:>8}{report['longest']:>9}")


if __name__ == "__main__":
    print_schedule(simulate_fifo(MORNING), "Morning list - arrival order")
    print()
    print_schedule(simulate_priority(MORNING), "Morning list - urgent first")
    print()
    compare(MORNING)`,
        language: "python",
        check:
          "Both policies report the same total table time, and urgent-first lowers the urgent cases' waits while raising the routine average.",
        hint:
          "If the two timelines are identical, no urgent case arrived while the scanner was busy in your sample data.",
      },
      {
        title: "Prove the edge cases with asserts",
        goal: "Check idle scanners, empty lists and the exact reordering rule with plain asserts.",
        concepts: ["assert", "Edge cases", "Regression safety"],
        instructions: [
          "An empty list must not crash `wait_report`, which is why it has an early return.",
          "Priority only reorders cases that are already waiting; a case that arrives later never overtakes the exam in progress.",
          "Assert the exact label order, because ordering is the behaviour you are claiming.",
        ],
        code: String.raw`def self_check() -> None:
    assert wait_minutes(simulate_fifo([])) == []

    same = [Patient("first", 0, 40), Patient("urgent", 10, 20)]
    assert [p.label for _, p in simulate_fifo(same)] == ["first", "urgent"]
    assert [p.label for _, p in simulate_priority(same)] == ["first", "urgent"]

    crowd = [
        Patient("first", 0, 40),
        Patient("second", 10, 20),
        Patient("urgent", 15, 20, urgent=True),
    ]
    assert [p.label for _, p in simulate_priority(crowd)] == ["first", "urgent", "second"]
    assert wait_minutes(simulate_priority(crowd)) == [0, 25, 50]

    print("5 checks passed")


if __name__ == "__main__":
    self_check()
    compare(MORNING)`,
        language: "python",
        check:
          "The script prints `5 checks passed` and then the comparison table without raising an AssertionError.",
        hint:
          "If the last assert fails, print `wait_minutes` for the crowd list and check which start time you expected.",
      },
    ],
    extensions: [
      "Add a no-show probability with `random.random()` and count unused scanner minutes.",
      "Model two scanners and send each patient to whichever becomes free first.",
      "Add prep and recovery room constraints so a second resource can become the bottleneck.",
      "Export the schedule as CSV and load it into the exam log database project.",
    ],
  }
);
