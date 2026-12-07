import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0007_memberapproval_applied"),
        ("org", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="WardChange",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("status", models.CharField(choices=[("pending", "Pending"), ("approved", "Approved"), ("rejected", "Rejected"), ("cancelled", "Cancelled")], default="pending", max_length=10)),
                ("reason", models.TextField(blank=True)),
                ("decided_at", models.DateTimeField(blank=True, null=True)),
                ("reviewer", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="reviewed_ward_changes", to=settings.AUTH_USER_MODEL)),
                ("target_gathering_place", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="ward_changes", to="org.gatheringplace")),
                ("target_ward", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="change_requests", to="org.ward")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="ward_changes", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.AddConstraint(
            model_name="wardchange",
            constraint=models.UniqueConstraint(condition=models.Q(status="pending"), fields=("user",), name="one_pending_ward_change_per_user"),
        ),
    ]
