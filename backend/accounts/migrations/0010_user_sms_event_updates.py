from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0009_memberconversion")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="sms_event_updates",
            field=models.BooleanField(
                default=False,
                help_text="Receive event reminders and cancellation texts when push is unavailable",
            ),
        ),
    ]
