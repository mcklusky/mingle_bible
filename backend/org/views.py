import uuid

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


class RegionList(ListAPIView):
    serializer_class = NamedSerializer
    queryset = Region.objects.all()


class StakeList(ListAPIView):
    """?region=<id> narrows to one region."""

    serializer_class = NamedSerializer

    def get_queryset(self):
        qs = Stake.objects.filter(is_active=True)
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
