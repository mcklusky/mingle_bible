from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0006_alter_roleassignment_role_and_more")]

    operations = [
        migrations.AlterField(
            model_name="memberapproval",
            name="decision",
            field=models.CharField(
                choices=[("applied", "Applied"), ("approved", "Approved"), ("rejected", "Rejected")],
                max_length=10,
            ),
        ),
    ]
