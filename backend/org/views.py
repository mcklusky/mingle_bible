import uuid

from django.db.models import Exists, OuterRef
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView

from .models import GatheringPlace, Region, Stake, Ward


class NamedSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class GatheringPlaceSerializer(serializers.ModelSerializer):
    class Meta:
        model = GatheringPlace
        fields = ["id", "name", "address", "gps_lat", "gps_lng"]


def uuid_param(request, name):
    value = request.query_params.get(name)
    if value is None:
        return None
    try:
        return uuid.UUID(value)
    except ValueError:
        raise ValidationError({name: "Not a valid id."})


def ready_stakes():
    """Stakes someone can actually join: at least one active ward and a gathering place serving them.
    The full Ghana list is loaded (load_ghana_units) before leaders add wards, and pickers must not dead-end."""
    return Stake.objects.filter(
        Exists(Ward.objects.filter(stake=OuterRef("pk"), is_active=True)),
        Exists(GatheringPlace.stakes.through.objects.filter(stake=OuterRef("pk"), gatheringplace__is_active=True)),
        is_active=True,
    )


class RegionList(ListAPIView):
    """Regions with at least one stake that is ready to join."""

    serializer_class = NamedSerializer

    def get_queryset(self):
        return Region.objects.filter(pk__in=ready_stakes().values("region_id"))


class StakeList(ListAPIView):
    """?region=<id> narrows to one region."""

    serializer_class = NamedSerializer

    def get_queryset(self):
        qs = ready_stakes()
        region = uuid_param(self.request, "region")
        return qs.filter(region_id=region) if region else qs


class WardList(ListAPIView):
    """?stake=<id> is required: a ward picker always follows a stake picker."""

    serializer_class = NamedSerializer

    def get_queryset(self):
        stake = uuid_param(self.request, "stake")
        if not stake:
            raise ValidationError({"stake": "Choose a stake first."})
        return Ward.objects.filter(is_active=True, stake_id=stake)


class GatheringPlaceList(ListAPIView):
    """?stake=<id> narrows to places serving that stake."""

    serializer_class = GatheringPlaceSerializer

    def get_queryset(self):
        qs = GatheringPlace.objects.filter(is_active=True)
        stake = uuid_param(self.request, "stake")
        return qs.filter(stakes=stake) if stake else qs
