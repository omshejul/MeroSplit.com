from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("ledger", "0045_mcp_token_bucket")]

    operations = [
        migrations.AddField("group", "quick_split", models.BooleanField(default=False, db_default=False)),
        migrations.AddField("participant", "quick_split_guest_id", models.UUIDField(null=True, editable=False)),
    ]
