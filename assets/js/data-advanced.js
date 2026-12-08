// Advanced projects — SEQ//LAB
window.MRI_PROJECTS = window.MRI_PROJECTS || [];
window.MRI_PROJECTS.push(
  {
    id: "django-scheduler",
    title: "Django Scanner Scheduler",
    level: "Advanced",
    track: "Django",
    minutes: 150,
    tagline: "Build a booking system that refuses to double-book a scanner.",
    mriAngle:
      "A scanner minute is the most expensive thing in the department, and most scheduling is still done by hand. A small app with real overlap rules is exactly the kind of tool a lead technologist wishes existed.",
    outcome:
      "A working Django app with models for scanners, protocols and slots, admin support, validated bookings and a tested overlap rule.",
    topics: ["Django models", "ModelForm validation", "Admin", "Templates", "Tests"],
    prereqs: [
      "Python functions, classes and imports",
      "Enough HTML to read a template",
      "One Django or Flask tutorial finished"
    ],
    steps: [
      {
        title: "Create the project and the booking app",
        goal:
          "Start an isolated Django project and add a `booking` app that will hold every model, form and view.",
        concepts: ["Virtual environments", "Project vs app"],
        instructions: [
          "A virtual environment keeps Django pinned to this folder, which matters when you later ship it to a laptop in the department.",
          "`django-admin startproject mri_suite .` puts `manage.py` in the current folder; the trailing dot avoids a redundant nested directory.",
          "Open `mri_suite/settings.py` and add `\"booking\"` to `INSTALLED_APPS`. Nothing else in the project works until that line exists.",
          "The server below is only to confirm the scaffold; stop it with Ctrl+C before the next step."
        ],
        code: String.raw`python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
python -m pip install "Django>=5.1,<6"

django-admin startproject mri_suite .
python manage.py startapp booking

python manage.py runserver`,
        language: "bash",
        check:
          "`python manage.py runserver` serves the Django welcome page at http://127.0.0.1:8000 and a `booking` folder sits next to `manage.py`.",
        hint:
          "If `django-admin` is not found, the virtual environment is not active — run the activate line again."
      },
      {
        title: "Model scanners, protocols and slots",
        goal:
          "Describe the department in three tables and give `Slot` a computed end time so overlap checks have something to compare.",
        concepts: ["ForeignKey", "TextChoices", "Properties"],
        instructions: [
          "A slot belongs to one scanner and one protocol; the protocol carries the duration, so the end time is derived rather than stored twice.",
          "`on_delete=models.PROTECT` on the protocol means deleting a protocol that is still booked raises an error instead of silently erasing history.",
          "The `Meta.indexes` line is not decoration: every overlap query filters on scanner and start time, and that is the index a real database will use.",
          "Keep `patient_ref` as a local accession stand-in. Do not put patient identifiers into a learning project."
        ],
        code: String.raw`# booking/models.py
from datetime import timedelta

from django.db import models


class Scanner(models.Model):
    class Bore(models.TextChoices):
        WIDE = "wide", "70 cm wide bore"
        STANDARD = "standard", "60 cm standard bore"

    name = models.CharField(max_length=40, unique=True)
    bore = models.CharField(max_length=12, choices=Bore.choices, default=Bore.STANDARD)
    field_strength_t = models.DecimalField(max_digits=3, decimal_places=1, default=1.5)

    def __str__(self):
        return self.name


class Protocol(models.Model):
    name = models.CharField(max_length=60, unique=True)
    duration_min = models.PositiveSmallIntegerField(default=20)
    needs_wide_bore = models.BooleanField(default=False)

    def __str__(self):
        return self.name


class Slot(models.Model):
    scanner = models.ForeignKey(Scanner, on_delete=models.CASCADE, related_name="slots")
    protocol = models.ForeignKey(Protocol, on_delete=models.PROTECT, related_name="slots")
    start = models.DateTimeField()
    patient_ref = models.CharField(max_length=20, help_text="Local accession, not a real name")

    class Meta:
        ordering = ["start"]
        indexes = [models.Index(fields=["scanner", "start"])]

    def __str__(self):
        return f"{self.scanner} {self.start:%Y-%m-%d %H:%M} {self.protocol}"

    @property
    def end(self):
        return self.start + timedelta(minutes=self.protocol.duration_min)`,
        language: "python",
        check:
          "`python manage.py makemigrations booking` reports three new models and `python manage.py check` prints no errors.",
        hint:
          "If Django complains that `models` has no attribute `TextChoices`, you are on Django 2.x — check `pip show django`."
      },
      {
        title: "Migrate and register in the admin",
        goal:
          "Create the tables and get an admin screen you can use to seed scanners and protocols without writing scripts.",
        concepts: ["Migrations", "ModelAdmin", "Superusers"],
        instructions: [
          "Run `python manage.py makemigrations booking`, then `python manage.py migrate`. The first writes a migration file; the second changes the database.",
          "Register all three models. `list_display` and `list_filter` turn a bare list page into something a scheduler would actually use.",
          "Create yourself with `python manage.py createsuperuser`, log in at `/admin/`, and add two scanners and the protocols `T1 axial` (20 min), `T2 FLAIR` (30 min) and `DWI` (45 min).",
          "Give one protocol `needs_wide_bore=True` and leave both scanners standard; you will need that case in the next step."
        ],
        code: String.raw`# booking/admin.py
from django.contrib import admin

from .models import Protocol, Scanner, Slot


@admin.register(Scanner)
class ScannerAdmin(admin.ModelAdmin):
    list_display = ("name", "bore", "field_strength_t")
    list_filter = ("bore",)
    search_fields = ("name",)


@admin.register(Protocol)
class ProtocolAdmin(admin.ModelAdmin):
    list_display = ("name", "duration_min", "needs_wide_bore")
    list_filter = ("needs_wide_bore",)
    search_fields = ("name",)


@admin.register(Slot)
class SlotAdmin(admin.ModelAdmin):
    list_display = ("start", "scanner", "protocol", "patient_ref", "end")
    list_filter = ("scanner", "protocol")
    date_hierarchy = "start"
    autocomplete_fields = ("scanner", "protocol")`,
        language: "python",
        check:
          "`/admin/` lists Scanners, Protocols and Slots, and saving a slot shows its computed end time in the list.",
        hint:
          "`end` works in `list_display` because it is a property on the model; if it errors, check you imported `timedelta`."
      },
      {
        title: "Reject impossible bookings in the model",
        goal:
          "Add one method that enforces the two rules no scheduler can break: bore compatibility and no overlapping slots on one scanner.",
        concepts: ["ValidationError", "Interval overlap", "Data integrity"],
        instructions: [
          "Overlap is a two-sided condition: another slot clashes if it starts before this slot ends **and** ends after this slot starts. Back-to-back bookings are allowed because the comparison is strict.",
          "The query narrows to the same scanner and the same calendar day, then Python compares intervals. That is easy to read; step 8 of the extensions moves it into the database.",
          "Guard the early return when `protocol` or `start` is missing — required-field errors are reported by the form, and this method should not crash on `None`.",
          "`full_clean()` calls `clean()`. `save()` does not, which is why the form in the next step still matters."
        ],
        code: String.raw`# booking/models.py — add these imports and the method below to Slot
from django.core.exceptions import ValidationError
from django.utils import timezone

    def clean(self):
        if not (self.scanner_id and self.protocol_id and self.start):
            return

        if self.protocol.needs_wide_bore and self.scanner.bore != Scanner.Bore.WIDE:
            raise ValidationError(
                {"scanner": "This protocol needs the wide-bore scanner."}
            )

        day_start = self.start.replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        others = (
            Slot.objects.select_related("protocol")
            .filter(scanner=self.scanner, start__gte=day_start, start__lt=day_end)
            .exclude(pk=self.pk)
        )
        for other in others:
            if other.start < self.end and self.start < other.end:
                raise ValidationError(
                    f"Overlaps {other.protocol.name} at "
                    f"{timezone.localtime(other.start):%H:%M}."
                )`,
        language: "python",
        check:
          "In `python manage.py shell`, saving two slots that overlap by one minute and then calling `full_clean()` raises a `ValidationError` with `Overlaps` in the message.",
        hint:
          "Use `python manage.py shell -c \"...\"` for a one-liner, or start the shell and build the objects line by line."
      },
      {
        title: "Build the booking form",
        goal:
          "Wrap the model in a `ModelForm`, give the datetime field a browser-friendly widget, and surface clashes on the start field.",
        concepts: ["ModelForm", "Cross-field validation", "Widgets"],
        instructions: [
          "`Meta.fields` decides what the user can edit. Never use `__all__` on a model with a patient field.",
          "`forms.DateTimeInput(attrs={\"type\": \"datetime-local\"})` gives a real picker in the browser. The `format` argument is what renders an existing value back into that input.",
          "The overlap check here duplicates the model rule on purpose: the model guarantees integrity for every write path, the form gives a field-level message a scheduler can act on.",
          "`self.instance.pk` is `None` for a new booking, and `exclude(pk=None)` is harmless — it simply excludes nothing."
        ],
        code: String.raw`# booking/forms.py
from datetime import timedelta

from django import forms
from django.utils import timezone

from .models import Slot


class SlotForm(forms.ModelForm):
    class Meta:
        model = Slot
        fields = ["scanner", "protocol", "start", "patient_ref"]
        widgets = {
            "start": forms.DateTimeInput(
                attrs={"type": "datetime-local"},
                format="%Y-%m-%dT%H:%M",
            )
        }

    def clean(self):
        cleaned = super().clean()
        scanner = cleaned.get("scanner")
        protocol = cleaned.get("protocol")
        start = cleaned.get("start")
        if not (scanner and protocol and start):
            return cleaned

        end = start + timedelta(minutes=protocol.duration_min)
        nearby = (
            Slot.objects.select_related("protocol")
            .filter(scanner=scanner, start__lt=end, start__gte=start - timedelta(hours=4))
            .exclude(pk=self.instance.pk)
        )
        for other in nearby:
            if other.end > start:
                self.add_error(
                    "start",
                    f"Overlaps {other.protocol.name} at "
                    f"{timezone.localtime(other.start):%H:%M}.",
                )
                break
        return cleaned`,
        language: "python",
        check:
          "`python manage.py shell` followed by constructing `SlotForm` with overlapping data returns `form.errors[\"start\"]`, while a slot starting exactly at the previous end time validates.",
        hint:
          "The four-hour lookback is a cheap bound: any slot starting earlier than that cannot still be running, because no protocol is longer than four hours."
      },
      {
        title: "One view for the list and the form",
        goal:
          "Handle GET and POST in a single view so the schedule page and the booking form live on the same screen.",
        concepts: ["Function views", "POST/redirect/GET", "URL namespaces"],
        instructions: [
          "`SlotForm(request.POST or None)` is unbound on GET and bound on POST, so one variable serves both paths.",
          "Redirect after a successful save. Reloading a POST page otherwise re-submits the booking and you get a duplicate.",
          "`app_name = \"booking\"` plus `reverse(\"booking:schedule\")` keeps URLs reversible when you move the app under a prefix later.",
          "Wire it up: create `booking/urls.py`, then add `path(\"\", include(\"booking.urls\"))` to `mri_suite/urls.py`."
        ],
        code: String.raw`# booking/views.py
from django.contrib import messages
from django.shortcuts import redirect, render
from django.utils import timezone

from .forms import SlotForm
from .models import Slot


def schedule(request):
    form = SlotForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        slot = form.save()
        messages.success(
            request,
            f"Booked {slot.protocol.name} on {slot.scanner.name} "
            f"at {timezone.localtime(slot.start):%H:%M}.",
        )
        return redirect("booking:schedule")

    today = timezone.localdate()
    slots = (
        Slot.objects.select_related("scanner", "protocol")
        .filter(start__date=today)
        .order_by("scanner__name", "start")
    )
    return render(
        request,
        "booking/schedule.html",
        {"slots": slots, "form": form, "today": today},
    )


# booking/urls.py
from django.urls import path

from . import views

app_name = "booking"
urlpatterns = [path("", views.schedule, name="schedule")]`,
        language: "python",
        check:
          "`python manage.py check` passes and `/` resolves to the schedule view, even though the template does not exist yet — the next step fixes the 500.",
        hint:
          "If the page raises `TemplateDoesNotExist`, check the file lands in `booking/templates/booking/schedule.html`, not one folder too high."
      },
      {
        title: "Render the day list and the form",
        goal:
          "Write one template that shows today's bookings per scanner and posts new ones back to the same URL.",
        concepts: ["Django templates", "Template tags", "CSRF"],
        instructions: [
          "`{% csrf_token %}` is required on every POST form; without it Django returns 403 and the message is easy to misread as a broken view.",
          "`{{ form.as_p }}` renders labels, inputs and validation errors. Once the layout matters you can loop over fields instead, but start here.",
          "The `{% empty %}` clause is the template equivalent of a fallback row — a schedule page that shows a blank table looks broken.",
          "`{{ slot.start|time:\"H:i\" }}` formats the datetime; `{{ today }}` prints the date the view passed in."
        ],
        code: String.raw`{# booking/templates/booking/schedule.html #}
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Schedule — {{ today }}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 46rem; margin: 2rem auto; padding: 0 1rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: .45rem .6rem; border-bottom: 1px solid #d7dee6; }
    .msgs { list-style: none; padding: .6rem .8rem; background: #e8faf6; border-radius: 6px; }
  </style>
</head>
<body>
  <h1>Schedule — {{ today }}</h1>
  {% if messages %}
    <ul class="msgs">{% for m in messages %}<li>{{ m }}</li>{% endfor %}</ul>
  {% endif %}

  <table>
    <thead><tr><th>Time</th><th>Scanner</th><th>Protocol</th><th>Ref</th></tr></thead>
    <tbody>
      {% for slot in slots %}
        <tr>
          <td>{{ slot.start|time:"H:i" }}</td>
          <td>{{ slot.scanner.name }}</td>
          <td>{{ slot.protocol.name }}</td>
          <td>{{ slot.patient_ref }}</td>
        </tr>
      {% empty %}
        <tr><td colspan="4">No bookings yet today.</td></tr>
      {% endfor %}
    </tbody>
  </table>

  <h2>Book a slot</h2>
  <form method="post">
    {% csrf_token %}
    {{ form.as_p }}
    <button type="submit">Book</button>
  </form>
</body>
</html>`,
        language: "html",
        check:
          "Loading `/` shows an empty table and the form; booking a slot adds a row and shows a confirmation message.",
        hint:
          "The `{# ... #}` comment on line one is stripped by the template engine, so it never reaches the browser."
      },
      {
        title: "Test the rules that cost money",
        goal:
          "Write tests for a clash, a back-to-back booking and the view redirect, so a later refactor cannot quietly allow double-booking.",
        concepts: ["TestCase", "Fixtures in setUp", "Client requests"],
        instructions: [
          "`Slot.objects.create` skips validation on purpose — that lets a test set up the conflicting slot quickly without going through a form.",
          "Post ISO datetimes (`2026-01-12T09:10`) instead of a natural-language string; the ISO format is what the browser sends and what `DateTimeField` reads without guessing.",
          "`assertTrue(form.is_valid(), form.errors)` prints the errors when the assertion fails, which saves a debugging round trip.",
          "Run `python manage.py test booking` from the project root. Add a `Slot` for a scanner that is already busy and watch the test go red before you trust it."
        ],
        code: String.raw`# booking/tests.py
from datetime import datetime

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from .forms import SlotForm
from .models import Protocol, Scanner, Slot


class BookingTests(TestCase):
    def setUp(self):
        self.mr1 = Scanner.objects.create(name="MR1", field_strength_t=1.5)
        self.t1 = Protocol.objects.create(name="T1 axial", duration_min=20)
        self.flair = Protocol.objects.create(name="T2 FLAIR", duration_min=30)
        self.start = timezone.make_aware(datetime(2026, 1, 12, 9, 0))

    def test_overlapping_slot_is_rejected(self):
        Slot.objects.create(
            scanner=self.mr1, protocol=self.t1, start=self.start, patient_ref="ACC-1"
        )
        form = SlotForm(data={
            "scanner": self.mr1.pk,
            "protocol": self.flair.pk,
            "start": "2026-01-12T09:10",
            "patient_ref": "ACC-2",
        })
        self.assertFalse(form.is_valid())
        self.assertIn("start", form.errors)

    def test_back_to_back_slot_is_allowed(self):
        Slot.objects.create(
            scanner=self.mr1, protocol=self.t1, start=self.start, patient_ref="ACC-1"
        )
        form = SlotForm(data={
            "scanner": self.mr1.pk,
            "protocol": self.flair.pk,
            "start": "2026-01-12T09:20",
            "patient_ref": "ACC-2",
        })
        self.assertTrue(form.is_valid(), form.errors)

    def test_schedule_view_books_and_redirects(self):
        response = self.client.post(reverse("booking:schedule"), {
            "scanner": self.mr1.pk,
            "protocol": self.t1.pk,
            "start": "2026-01-13T08:00",
            "patient_ref": "ACC-9",
        })
        self.assertRedirects(response, reverse("booking:schedule"))
        self.assertEqual(Slot.objects.count(), 1)`,
        language: "python",
        check:
          "`python manage.py test booking` runs three tests and all pass; changing `09:10` to `09:21` keeps the first test green only if the overlap span is right.",
        hint:
          "Timezone warnings in tests mean `USE_TZ` is on and your input was naive — the ISO string path is already handled, so prefer it over `datetime` objects."
      }
    ],
    extensions: [
      "Move the overlap rule into the database with a Postgres `ExclusionConstraint` on a `tstzrange` and the `btree_gist` extension, so two concurrent requests cannot both pass validation.",
      "Wrap booking in `transaction.atomic()` with `select_for_update()` on the scanner row, then write a test that runs two requests at once.",
      "Add per-technologist rosters and a `Slot.technologist` FK, then filter the day view by who is on shift.",
      "Emit an `.ics` calendar file per scanner day so coordinators can subscribe from their own calendar."
    ]
  },
  {
    id: "recon-api",
    title: "Recon Service and Viewer",
    level: "Advanced",
    track: "Python · FastAPI",
    minutes: 180,
    tagline: "Serve a reconstructed slice as PNG and window it live in the browser.",
    mriAngle:
      "Window and level is the one control every technologist touches on every study. Building the mapping yourself explains why the same image looks diagnostic at W 80 / L 40 and flat at W 400.",
    outcome:
      "A FastAPI service that renders windowed slices as PNG plus a canvas viewer with live width and level sliders.",
    topics: ["NumPy arrays", "Window/level mapping", "FastAPI", "PNG encoding", "Canvas"],
    prereqs: [
      "Python and basic NumPy indexing",
      "HTTP query strings and JSON",
      "A little JavaScript: fetch, canvas, DOM events"
    ],
    steps: [
      {
        title: "Synthesize a slice to reconstruct",
        goal:
          "Generate a 256×256 magnitude image that looks roughly axial, so the service has data without needing patient files.",
        concepts: ["NumPy grids", "Boolean masks", "Synthetic phantoms"],
        instructions: [
          "`np.mgrid` gives you coordinate arrays; `np.hypot` turns them into a radius from the centre, which is all a head phantom needs.",
          "Values are kept in 0–1 rather than Hounsfield units. Real MR magnitude images are arbitrary units anyway, which is why window width is expressed in the same units as the data.",
          "Add Gaussian noise. Without it the window sliders look like a toggle and you cannot see the difference between a narrow and a wide window.",
          "Install the dependencies now: `python -m pip install \"fastapi[standard]\" pillow numpy`."
        ],
        code: String.raw`# recon/make_image.py
import numpy as np


def phantom(size=256, seed=7):
    """A crude axial slice: scalp ring, brain, two ventricles, one lesion, noise."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size]
    cy = cx = (size - 1) / 2.0
    dx = (x - cx) / size
    dy = (y - cy) / size
    r = 2.0 * np.hypot(dx, dy)

    img = np.zeros((size, size), dtype=np.float32)
    img[r < 0.95] = 0.35                                  # brain parenchyma
    img[(r < 0.95) & (r > 0.90)] = 0.90                   # scalp / skull
    for side in (-1, 1):                                  # lateral ventricles
        vent = ((dx - side * 0.07) / 0.045) ** 2 + ((dy + 0.02) / 0.16) ** 2 < 1
        img[vent] = 0.08
    lesion = ((dx - 0.22) / 0.07) ** 2 + ((dy + 0.14) / 0.06) ** 2 < 1
    img[lesion] = 0.95
    img += rng.normal(0.0, 0.02, img.shape)
    return np.clip(img, 0.0, 1.0)


if __name__ == "__main__":
    slice_ = phantom()
    np.save("slice.npy", slice_)
    print(slice_.shape, float(slice_.min()), float(slice_.max()))`,
        language: "python",
        check:
          "`python recon/make_image.py` prints `(256, 256) 0.0 1.0` and writes `slice.npy` in the project root.",
        hint:
          "Save the array in the folder you will run the server from; the next step loads `slice.npy` by relative path."
      },
      {
        title: "Implement window and level",
        goal:
          "Map a range of intensities onto black through white, clipping everything outside it.",
        concepts: ["Linear mapping", "Clipping", "Saturation"],
        instructions: [
          "Level is the centre of the displayed range, width is how much range you show: `lo = level - width / 2`, `hi = level + width / 2`.",
          "Everything below `lo` becomes black and everything above `hi` becomes white. That clipping is the whole point — it is what makes soft tissue visible at narrow widths.",
          "Keep the function float-in, float-out and convert to 8-bit only at the edge. Mixing the two is where off-by-one grey levels come from.",
          "Run the demo with `python -m recon.window` from the project root so the `recon` package import resolves."
        ],
        code: String.raw`# recon/window.py
import numpy as np


def apply_window(img, width, level):
    """Map [level - width/2, level + width/2] onto 0..1, clipping outside."""
    if width <= 0:
        raise ValueError("window width must be positive")
    lo = level - width / 2.0
    hi = level + width / 2.0
    return np.clip((img - lo) / (hi - lo), 0.0, 1.0)


def to_uint8(windowed):
    return np.rint(np.clip(windowed, 0.0, 1.0) * 255).astype(np.uint8)


if __name__ == "__main__":
    from recon.make_image import phantom

    img = phantom()
    for width, level in [(1.0, 0.5), (0.4, 0.4), (0.1, 0.9)]:
        out = to_uint8(apply_window(img, width, level))
        saturated = np.mean((out == 0) | (out == 255))
        print(f"w={width} l={level} mean={out.mean():.1f} sat={saturated:.2%}")`,
        language: "python",
        check:
          "Three rows print and the `sat` value grows as the width shrinks — that is clipped pixels becoming pure black or white.",
        hint:
          "If the module cannot be found, you ran `python recon/window.py` instead of `python -m recon.window`, so the project root is not on `sys.path`."
      },
      {
        title: "Expose the slice as a PNG endpoint",
        goal:
          "Wrap the windowing function in a FastAPI route that takes width, level and invert as query parameters.",
        concepts: ["FastAPI routes", "Query validation", "PNG in memory"],
        instructions: [
          "`Query(0.6, gt=0, le=2.0)` is validation *and* documentation: FastAPI rejects bad values with a 422 and shows the bounds in `/docs`.",
          "Encode into a `BytesIO` buffer rather than touching disk. A recon service that writes a temp file per request falls over at reading-room concurrency.",
          "`Image.fromarray` infers `L` mode from a 2-D `uint8` array, so do not pass `mode` explicitly — recent Pillow versions deprecate it.",
          "Create `recon/static/` and an empty `recon/__init__.py` before starting the server; the static mount refuses to initialise without the folder."
        ],
        code: String.raw`# recon/app.py
from io import BytesIO

import numpy as np
from fastapi import FastAPI, Query
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from PIL import Image

from recon.window import apply_window, to_uint8

app = FastAPI(title="Recon service", version="0.1.0")
SLICE = np.load("slice.npy")


@app.get("/slice.png")
def slice_png(
    width: float = Query(0.6, gt=0.0, le=2.0),
    level: float = Query(0.4, ge=0.0, le=1.0),
    invert: bool = False,
):
    windowed = apply_window(SLICE, width, level)
    if invert:
        windowed = 1.0 - windowed

    buffer = BytesIO()
    Image.fromarray(to_uint8(windowed)).save(buffer, format="PNG")
    return Response(
        content=buffer.getvalue(),
        media_type="image/png",
        headers={"Cache-Control": "no-store"},
    )


app.mount("/viewer", StaticFiles(directory="recon/static", html=True), name="viewer")`,
        language: "python",
        check:
          "`python -c \"import recon.app\"` from the project root succeeds; a missing `slice.npy` or static folder is the only thing that can fail here.",
        hint:
          "If the static mount raises `RuntimeError: Directory does not exist`, run `mkdir -p recon/static` and restart."
      },
      {
        title: "Run the service and fetch a window",
        goal:
          "Start uvicorn, confirm the endpoint returns real PNG bytes, and compare two window settings by eye.",
        concepts: ["uvicorn", "curl", "HTTP status codes"],
        instructions: [
          "Start the server in one terminal and leave it running; `--reload` restarts it whenever you save Python.",
          "In a second terminal, fetch the same slice with a wide and a narrow window. Compare the two files: the narrow one should have more black background and a brighter lesion.",
          "Open `/docs` in a browser. The generated form lets you change width and level without curl, which is the fastest way to explore the parameter space.",
          "A 422 response means FastAPI rejected your query string — read the JSON body, it names the parameter."
        ],
        code: String.raw`python -m pip install "fastapi[standard]" pillow numpy
touch recon/__init__.py
mkdir -p recon/static

uvicorn recon.app:app --reload --port 8000

# second terminal
curl -s -o wide.png  "http://127.0.0.1:8000/slice.png?width=1.0&level=0.5"
curl -s -o narrow.png "http://127.0.0.1:8000/slice.png?width=0.3&level=0.55"
file wide.png narrow.png`,
        language: "bash",
        check:
          "`file` reports `PNG image data, 256 x 256` for both files and the two images look visibly different.",
        hint:
          "If curl returns HTML instead of a PNG, the path is wrong — `/slice.png` has no trailing slash and no `/api` prefix."
      },
      {
        title: "Draw the slice on a canvas",
        goal:
          "Create the viewer page that fills the stage with the returned image and holds the slider markup.",
        concepts: ["HTML layout", "Canvas element", "Static assets"],
        instructions: [
          "The canvas is fixed at 256×256 internally and stretched by CSS. That keeps the reconstruction resolution independent of the window size.",
          "`image-rendering: pixelated` stops the browser from smoothing the pixels, so you see the actual reconstructed data.",
          "The script tag points at `/viewer/viewer.js`, which is served from the same static mount as this page — no extra server needed.",
          "Save this as `recon/static/viewer.html` and open `http://127.0.0.1:8000/viewer/viewer.html`."
        ],
        code: String.raw`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Recon viewer</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #0a0f14; color: #dfe9f2; }
    main { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 16px;
           padding: 16px; height: 100vh; box-sizing: border-box; }
    .stage { display: grid; place-items: center; background: #000; border-radius: 10px; overflow: hidden; }
    canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; }
    aside { display: flex; flex-direction: column; gap: 18px; }
    label { display: block; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #8ea3b4; }
    output { float: right; color: #2fe0c8; font-variant-numeric: tabular-nums; }
    input[type="range"] { width: 100%; accent-color: #2fe0c8; }
    #status { font-size: 12px; color: #8ea3b4; margin-top: auto; }
  </style>
</head>
<body>
  <main>
    <div class="stage">
      <canvas id="view" width="256" height="256"></canvas>
    </div>
    <aside>
      <div>
        <label for="width">Width <output id="widthOut">0.60</output></label>
        <input id="width" type="range" min="0.05" max="1" step="0.01" value="0.6">
      </div>
      <div>
        <label for="level">Level <output id="levelOut">0.40</output></label>
        <input id="level" type="range" min="0" max="1" step="0.01" value="0.4">
      </div>
      <p id="status">loading</p>
    </aside>
  </main>
  <script src="/viewer/viewer.js"></script>
</body>
</html>`,
        language: "html",
        check:
          "The page loads with an empty black stage, the two sliders, and a console error about a missing `viewer.js` — step 6 supplies it.",
        hint:
          "If the page 404s, remember the mount is `html=True`, so the file is served at `/viewer/viewer.html`."
      },
      {
        title: "Wire the sliders to the service",
        goal:
          "Fetch a new PNG whenever a slider moves, without queueing a request per pixel of drag.",
        concepts: ["fetch", "createImageBitmap", "Debouncing"],
        instructions: [
          "`createImageBitmap` decodes off the main thread, so dragging stays smooth even at larger matrices.",
          "Call `bitmap.close()` after drawing. Each decoded bitmap holds memory and a slider drag can create dozens.",
          "The `inFlight` / `dirty` pair is a minimal throttle: one request at a time, and if the user moved a slider meanwhile, re-render once when the current fetch finishes.",
          "Round the values to two decimals before sending so the browser and the server agree on the string form."
        ],
        code: String.raw`// recon/static/viewer.js
const canvas = document.querySelector("#view");
const ctx = canvas.getContext("2d");
const widthEl = document.querySelector("#width");
const levelEl = document.querySelector("#level");
const widthOut = document.querySelector("#widthOut");
const levelOut = document.querySelector("#levelOut");
const statusEl = document.querySelector("#status");

let inFlight = false;
let dirty = false;

async function render() {
  if (inFlight) {
    dirty = true;
    return;
  }
  inFlight = true;

  const width = Number(widthEl.value).toFixed(2);
  const level = Number(levelEl.value).toFixed(2);
  widthOut.textContent = width;
  levelOut.textContent = level;

  try {
    const res = await fetch("/slice.png?width=" + width + "&level=" + level);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const bitmap = await createImageBitmap(await res.blob());
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    statusEl.textContent = "width " + width + "  level " + level;
  } catch (error) {
    statusEl.textContent = "error: " + error.message;
  } finally {
    inFlight = false;
    if (dirty) {
      dirty = false;
      render();
    }
  }
}

widthEl.addEventListener("input", render);
levelEl.addEventListener("input", render);
render();`,
        language: "javascript",
        check:
          "Dragging the sliders changes the image immediately, and the status line matches the values on screen.",
        hint:
          "If the image stays black, open DevTools: a 422 means the query string is out of range, a blocked request means the page is not served from the same origin as the API."
      },
      {
        title: "Cache renders and measure the win",
        goal:
          "Avoid re-encoding the same window twice and give the browser an ETag so repeated views cost nothing.",
        concepts: ["lru_cache", "ETag", "PNG cost"],
        instructions: [
          "Encoding a 256×256 PNG is cheap; at 512×512 and hundreds of requests per minute it is not. Cache the finished bytes, not the array.",
          "Round the floats to three decimals before they hit the cache key. Otherwise `0.6000000001` and `0.6` are two different entries for one image.",
          "An ETag lets the browser skip the body on the next request for the same window; `max-age=60` covers the common back-and-forth in a reading session.",
          "Return the ETag header and check it with `curl -I`. If the value changes between identical requests, your cache key is unstable."
        ],
        code: String.raw`# recon/app.py — replace the endpoint section
import hashlib
from functools import lru_cache


@lru_cache(maxsize=128)
def render_png(width: float, level: float, invert: bool) -> bytes:
    windowed = apply_window(SLICE, width, level)
    if invert:
        windowed = 1.0 - windowed
    buffer = BytesIO()
    Image.fromarray(to_uint8(windowed)).save(buffer, format="PNG")
    return buffer.getvalue()


@app.get("/slice.png")
def slice_png(
    width: float = Query(0.6, gt=0.0, le=2.0),
    level: float = Query(0.4, ge=0.0, le=1.0),
    invert: bool = False,
):
    data = render_png(round(width, 3), round(level, 3), invert)
    etag = hashlib.sha1(data).hexdigest()
    return Response(
        content=data,
        media_type="image/png",
        headers={"ETag": etag, "Cache-Control": "public, max-age=60"},
    )`,
        language: "python",
        check:
          "Two `curl -s -o /dev/null -w \"%{time_total}\\n\"` calls with identical parameters return nearly identical times and the same ETag from `curl -I`.",
        hint:
          "Restart uvicorn after editing; with `--reload` a cached module can survive a syntax error and confuse the timing."
      }
    ],
    extensions: [
      "Read real data with `pydicom`: take an MR series, sort by `InstanceNumber`, apply the file's own rescale slope and intercept before windowing.",
      "Add a `/series` endpoint returning slice metadata and a scroll bar that steps through slices at a fixed window.",
      "Add protocol presets (brain W 80 / L 40, bone W 2000 / L 400) as buttons that move both sliders at once.",
      "Run the reconstruction in a Web Worker or WASM so the main thread never blocks on large matrices."
    ]
  },
  {
    id: "bloch-sim",
    title: "Bloch Equation Spin Simulator",
    level: "Expert",
    track: "Python · NumPy",
    minutes: 150,
    tagline: "Simulate magnetization, sweep the flip angle, and find the Ernst angle yourself.",
    mriAngle:
      "Every spoiled gradient-echo protocol you run is a compromise between flip angle, TR and T1. This project derives that compromise numerically and shows why 15° is not arbitrary.",
    outcome:
      "A NumPy simulator of relaxation, precession and RF pulses that reproduces spoiled GRE steady state and the Ernst angle.",
    topics: ["Bloch equations", "Numerical integration", "Steady state", "matplotlib"],
    prereqs: [
      "NumPy arrays and vector arithmetic",
      "Exponentials, trigonometry, radians",
      "Comfort reading T1/T2/TR/TE notation"
    ],
    steps: [
      {
        title: "Represent one spin and let it relax",
        goal:
          "Hold magnetization as a 3-vector and evolve it through T1 recovery and T2 decay for a time step.",
        concepts: ["State vector", "Exponential relaxation", "Longitudinal vs transverse"],
        instructions: [
          "`M = [Mx, My, Mz]`. Transverse components decay with T2; the longitudinal component recovers toward `M0` with T1.",
          "The closed-form update is exact for a free interval — no integration error. `exp(-dt/T2)` multiplies Mxy, and `M0 + (Mz - M0) * exp(-dt/T1)` moves Mz toward equilibrium.",
          "Use seconds everywhere. Mixing milliseconds into `exp(-dt/T1)` is the single most common bug in this project.",
          "Run `python bloch.py` to see the asymmetry: after 100 ms, transverse is nearly gone while longitudinal has barely recovered."
        ],
        code: String.raw`# bloch.py
import numpy as np

M0 = 1.0
T1 = 0.900   # s, white matter at 1.5 T
T2 = 0.090   # s


def relax(m, dt, t1=T1, t2=T2, m0=M0):
    """Free evolution for dt seconds: T1 recovery of Mz, T2 decay of Mxy."""
    e1 = np.exp(-dt / t1)
    e2 = np.exp(-dt / t2)
    mx, my, mz = m
    return np.array([mx * e2, my * e2, m0 + (mz - m0) * e1])


if __name__ == "__main__":
    start = np.array([0.0, 1.0, 0.0])
    print("after 10 ms: ", np.round(relax(start, 0.010), 4))
    print("after 100 ms:", np.round(relax(start, 0.100), 4))`,
        language: "python",
        check:
          "The 100 ms line shows Mxy near 0.33 and Mz near 0.105, matching `exp(-0.1/0.09)` and `1 - exp(-0.1/0.9)`.",
        hint:
          "`np.round(..., 4)` only affects printing; keep the arrays at full precision for the later steps."
      },
      {
        title: "Add precession and a free-evolution loop",
        goal:
          "Rotate the transverse magnetization at an off-resonance frequency and interleave that rotation with relaxation.",
        concepts: ["Rotating frame", "Off-resonance", "Time stepping"],
        instructions: [
          "In the rotating frame, an off-resonant spin accrues phase at `2π·Δf·dt`. That is a 2-D rotation of `(Mx, My)`; `Mz` is untouched.",
          "Precession alone preserves `hypot(Mx, My)`; relaxation is what shrinks it. Test them separately before combining.",
          "`free_evolution` steps in 1 ms slices so relaxation and rotation stay interleaved. The exact closed form is only exact for one operation at a time.",
          "A 10 Hz offset is deliberately slow; at 1.5 T a few hundred Hz is realistic, and the loop still handles it because the step is small."
        ],
        code: String.raw`def precess(m, off_resonance_hz, dt):
    """Rotate Mxy by 2*pi*f*dt in the rotating frame; Mz is unchanged."""
    omega = 2.0 * np.pi * off_resonance_hz * dt
    c, s = np.cos(omega), np.sin(omega)
    mx, my, mz = m
    return np.array([mx * c - my * s, mx * s + my * c, mz])


def free_evolution(m, duration, off_resonance_hz=0.0, step=1e-3):
    """Interleave precession and relaxation until duration has passed."""
    t = 0.0
    while t < duration - 1e-12:
        dt = min(step, duration - t)
        m = precess(m, off_resonance_hz, dt)
        m = relax(m, dt)
        t += dt
    return m


if __name__ == "__main__":
    start = np.array([0.0, 1.0, 0.0])
    print("T2 only: ", np.round(free_evolution(start, 0.090), 4))
    print("10 Hz:   ", np.round(free_evolution(start, 0.090, 10.0), 4))`,
        language: "python",
        check:
          "`hypot(Mx, My)` is about `exp(-1) = 0.368` in both cases; only the phase differs between the two prints.",
        hint:
          "If the magnitude changes with off-resonance, you are applying `precess` after `relax` with a stale `mz` — the loop above already avoids that."
      },
      {
        title: "Rotate with an RF pulse",
        goal:
          "Apply an instantaneous flip about an axis in the transverse plane, including the phase of the pulse.",
        concepts: ["Rotation matrices", "Flip angle", "Pulse phase"],
        instructions: [
          "A hard 90° pulse takes `[0, 0, M0]` to `[0, M0, 0]`; a 180° pulse inverts Mz to `-M0`. Test both by hand before trusting the matrix.",
          "The pulse phase `p` rotates the axis: rotate the frame by `-p`, flip about x, rotate back by `+p`. Three small matrices are easier to audit than one closed form.",
          "The rotation about x used here is `y' = y cos a + z sin a`, `z' = -y sin a + z cos a`, which sends +z to +y at 90° as expected.",
          "Keep this instantaneous. Real pulses last milliseconds and have a slice profile; that becomes an extension, not a step."
        ],
        code: String.raw`def rf_pulse(m, flip_deg, phase_deg=0.0):
    """Instantaneous flip about an axis at phase_deg in the transverse plane."""
    a = np.radians(flip_deg)
    p = np.radians(phase_deg)
    ca, sa = np.cos(a), np.sin(a)
    cp, sp = np.cos(p), np.sin(p)

    rot_in = np.array([[cp, sp, 0.0], [-sp, cp, 0.0], [0.0, 0.0, 1.0]])
    rot_x = np.array([[1.0, 0.0, 0.0], [0.0, ca, sa], [0.0, -sa, ca]])
    rot_out = np.array([[cp, -sp, 0.0], [sp, cp, 0.0], [0.0, 0.0, 1.0]])
    return rot_out @ rot_x @ rot_in @ m


if __name__ == "__main__":
    m0 = np.array([0.0, 0.0, 1.0])
    print("90 deg: ", np.round(rf_pulse(m0, 90.0), 4))
    print("180 deg:", np.round(rf_pulse(m0, 180.0), 4))
    print("90 @ 90:", np.round(rf_pulse(m0, 90.0, 90.0), 4))`,
        language: "python",
        check:
          "The prints show `[0, 1, 0]`, `[0, 0, -1]` and `[-1, 0, 0]` respectively, up to rounding.",
        hint:
          "A negative Mz after 180° is correct, not a sign bug — inversion recovery protocols rely on it."
      },
      {
        title: "Run a spoiled gradient-echo train",
        goal:
          "Pulse, evolve to the echo, sample the signal, spoil the transverse magnetization and recover for the rest of TR — repeatedly.",
        concepts: ["Spoiled GRE", "Echo time", "Steady state"],
        instructions: [
          "Sample at TE: after the pulse, evolve for `te` seconds and record `hypot(Mx, My)` before anything else touches it.",
          "The spoiler destroys transverse magnetization at end of TR. That is what makes the sequence *spoiled*: no coherent transverse state carries into the next pulse.",
          "Only the remainder `tr - te` is left for longitudinal recovery, which is why the loop uses `relax(m, tr - te)` after zeroing Mxy.",
          "Two hundred pulses is enough to reach steady state at TR 30 ms; print the first five values to see the ramp."
        ],
        code: String.raw`def spoiled_gre(flip_deg, tr=0.030, te=0.006, n_pulses=200, dt=1e-3):
    """Signal at TE across a spoiled GRE train; returns one value per pulse."""
    m = np.array([0.0, 0.0, M0])
    signal = np.empty(n_pulses)

    for i in range(n_pulses):
        m = rf_pulse(m, flip_deg)
        m = free_evolution(m, te, step=dt)
        signal[i] = np.hypot(m[0], m[1])

        m[0] = 0.0                     # spoiler
        m[1] = 0.0
        m = relax(m, tr - te)          # recovery for the rest of TR

    return signal


if __name__ == "__main__":
    sig = spoiled_gre(15.0)
    print("first five:", np.round(sig[:5], 4))
    print("last five: ", np.round(sig[-5:], 4))`,
        language: "python",
        check:
          "The last five values are identical to four decimals at roughly 0.12, and the first values climb toward them.",
        hint:
          "If the signal never settles, check that you zeroed both `m[0]` and `m[1]` before the recovery step."
      },
      {
        title: "Sweep the flip angle",
        goal:
          "Run the train for a range of flip angles and find the angle that maximises steady-state signal.",
        concepts: ["Parameter sweep", "argmax", "Signal vs T1 weighting"],
        instructions: [
          "Sweep with a coarse step first (2°) to see the shape, then refine to 0.25° in the next step for the comparison.",
          "`np.argmax` returns an index, not a value — use it on the signal column and index the angle column.",
          "Also print 5°, 30°, 60° and 90°: the curve is asymmetric, falling off faster above the optimum than below it.",
          "This whole function is the experiment; keep it pure so the plot and the CSV in step 7 can reuse it."
        ],
        code: String.raw`def sweep(angles=np.arange(1.0, 91.0, 2.0), **kwargs):
    """Steady-state signal for each flip angle, as an (n, 2) array."""
    rows = [[float(a), float(spoiled_gre(float(a), **kwargs)[-1])] for a in angles]
    return np.array(rows)


if __name__ == "__main__":
    rows = sweep()
    peak = rows[int(np.argmax(rows[:, 1]))]
    print(f"peak at {peak[0]:.0f} deg, signal {peak[1]:.3f}")
    for angle in (5, 15, 30, 60, 90):
        print(f"{angle:2d} deg -> {float(spoiled_gre(angle)[-1]):.3f}")`,
        language: "python",
        check:
          "The peak is near 15° and the 90° signal is roughly a quarter of it — large flip angles saturate Mz faster than TR can recover it.",
        hint:
          "Looping 45 angles at 200 pulses each is 9,000 iterations; if it feels slow, lower `n_pulses` to 120 and confirm the steady state has still settled."
      },
      {
        title: "Verify against the Ernst angle",
        goal:
          "Compare the simulated optimum with `arccos(exp(-TR/T1))` and confirm they agree.",
        concepts: ["Ernst angle", "Analytic check", "Model validation"],
        instructions: [
          "The Ernst angle is the flip angle that maximises spoiled GRE signal for a given TR and T1: `α = arccos(exp(-TR/T1))`.",
          "At TR 30 ms and T1 900 ms this is about 14.7°. With a 0.25° sweep the simulated peak should sit within a fraction of a degree.",
          "This is the test that catches almost every implementation mistake: wrong TR/TE ordering, missing spoiler, or relaxation applied for the whole TR instead of `tr - te`.",
          "Convert with `np.degrees`; the arccos returns radians."
        ],
        code: String.raw`def ernst_angle(tr=0.030, t1=T1):
    """Flip angle that maximises spoiled GRE signal: arccos(exp(-TR/T1))."""
    return float(np.degrees(np.arccos(np.exp(-tr / t1))))


if __name__ == "__main__":
    theo = ernst_angle()
    print(f"Ernst angle, TR=30 ms, T1=900 ms: {theo:.2f} deg")

    rows = sweep(np.arange(1.0, 60.0, 0.25))
    measured = float(rows[int(np.argmax(rows[:, 1])), 0])
    print(f"simulated peak: {measured:.2f} deg")
    print(f"difference: {abs(measured - theo):.2f} deg")`,
        language: "python",
        check:
          "The two angles agree within about 0.2°, which validates the pulse, timing and spoiling logic together.",
        hint:
          "If the simulated peak is far off, temporarily set `te=0.0` to remove T2 decay from the comparison and see whether the gap closes."
      },
      {
        title: "Plot the curve and export the data",
        goal:
          "Produce a flip-angle curve with the Ernst angle marked, plus a CSV a spreadsheet can open.",
        concepts: ["matplotlib", "Data export", "Reproducible figures"],
        instructions: [
          "`matplotlib.use(\"Agg\")` before importing pyplot makes the script work on a machine with no display — useful when you run it over SSH.",
          "Write the CSV with `newline=\"\"`; without it Windows inserts blank rows between records.",
          "Round only at the export boundary, never in the simulation.",
          "Install with `python -m pip install numpy matplotlib` if you have not already."
        ],
        code: String.raw`import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


def write_report(path="flip_sweep.csv"):
    rows = sweep()
    with Path(path).open("w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["flip_deg", "signal"])
        writer.writerows(np.round(rows, 5))
    return rows


if __name__ == "__main__":
    rows = write_report()
    target = ernst_angle()

    fig, ax = plt.subplots(figsize=(6.4, 4.0))
    ax.plot(rows[:, 0], rows[:, 1], color="#2fe0c8", lw=2)
    ax.axvline(target, color="#ffb454", ls="--", lw=1, label=f"Ernst {target:.1f} deg")
    ax.set_xlabel("flip angle (deg)")
    ax.set_ylabel("signal at TE")
    ax.legend(frameon=False)
    fig.tight_layout()
    fig.savefig("flip_sweep.png", dpi=150)
    print(f"wrote flip_sweep.csv ({len(rows)} rows) and flip_sweep.png")`,
        language: "python",
        check:
          "`python bloch.py` writes `flip_sweep.png` and `flip_sweep.csv`, and the curve peaks exactly where the dashed line sits.",
        hint:
          "If the figure is empty, you saved before plotting — `savefig` after `ax.plot`, which the snippet already does."
      },
      {
        title: "Push the model: sweep TR",
        goal:
          "Hold the flip angle fixed and vary TR to see saturation release and the Ernst angle move with it.",
        concepts: ["Saturation", "TR dependence", "Protocol trade-offs"],
        instructions: [
          "At a fixed 15° flip, short TR leaves less time to recover and the signal drops — the same reason a 3D sequence with TR 8 ms needs a much smaller flip angle.",
          "Recompute the Ernst angle for each TR and print it alongside. The optimum climbs as TR grows, which is the practical link between your two sweeps.",
          "Read the table as a protocol discussion: if you shorten TR to save time, you must also lower the flip angle or lose signal.",
          "Try TR 10 ms and confirm the signal is roughly a third of the 100 ms value at the same flip angle."
        ],
        code: String.raw`def tr_sweep(tr_values=(0.010, 0.020, 0.030, 0.050, 0.100), flip_deg=15.0):
    """Signal at a fixed flip angle as TR changes, with the matching Ernst angle."""
    rows = []
    for tr in tr_values:
        rows.append([
            float(tr),
            float(spoiled_gre(flip_deg, tr=float(tr))[-1]),
            ernst_angle(tr=float(tr)),
        ])
    return np.array(rows)


if __name__ == "__main__":
    for tr, signal, ernst in tr_sweep():
        print(f"TR={tr * 1000:5.0f} ms  signal={signal:.3f}  Ernst={ernst:5.1f} deg")`,
        language: "python",
        check:
          "Signal rises with TR and the Ernst column rises from roughly 8.5° at 10 ms to 26.5° at 100 ms.",
        hint:
          "If your 10 ms row errors, the `relax` call is receiving a negative interval — `te` must stay shorter than `tr`."
      }
    ],
    extensions: [
      "Simulate a slice profile: run 51 isochromats across a range of off-resonance frequencies and weight them by a sinc-shaped excitation, then look at the slice thickness you actually get.",
      "Add bSSFP by keeping transverse coherence between pulses instead of spoiling, and reproduce the pass-band/stop-band bands.",
      "Replace the closed-form relaxation with a 4th-order Runge-Kutta integration of the full Bloch equations and compare the error at different step sizes.",
      "Simulate a k-space acquisition from a phantom, reconstruct with an inverse FFT, and connect the result back to the recon viewer project."
    ]
  }
);
