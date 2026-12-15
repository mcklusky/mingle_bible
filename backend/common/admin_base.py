"""Shared admin base: Unfold's ModelAdmin, with every "status" column shown as a coloured badge (decision 065)."""
from unfold import admin as unfold_admin
from unfold.decorators import display

# Waiting = orange, good = green, in progress = blue, stopped = red; anything else stays grey.
STATUS_COLOURS = {
    **dict.fromkeys(["pending", "pending_review", "open", "requested", "submitted", "waitlist"], "warning"),
    **dict.fromkeys(["active", "approved", "accepted", "actioned", "completed", "confirmed", "published", "visible"], "success"),
    **dict.fromkeys(["draft", "enrolled", "limited"], "info"),
    **dict.fromkeys(["cancelled", "declined", "deleted", "dropped", "hidden", "rejected", "suspended"], "danger"),
}


@display(description="Status", ordering="status", label=STATUS_COLOURS)
def status_badge(obj):
    return obj.status, getattr(obj, "get_status_display", lambda: obj.status)()


class ModelAdmin(unfold_admin.ModelAdmin):
    def get_list_display(self, request):
        return [status_badge if name == "status" else name for name in super().get_list_display(request)]
