"""Family history (PRD D): a private 5-generation fan chart, a log of family history work, and
anonymous totals for the member's gathering place so a ward can cheer each other on."""

from django.db.models import Count, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import IsOnboarded

from .models import Ancestor, FamilyHistoryLog

PERMS = [IsAuthenticated, IsOnboarded]
KINDS = [k.value for k in FamilyHistoryLog.Kind]


class AncestorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Ancestor
        fields = ["position", "name", "birth_year", "death_year", "place", "temple_done"]
        read_only_fields = ["position"]

    def validate_name(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Add their name.")
        return v

    def validate(self, data):
        this_year = timezone.localdate().year
        for f in ("birth_year", "death_year"):
            y = data.get(f)
            if y is not None and not 1000 <= y <= this_year:
                raise serializers.ValidationError({f: f"Use a year between 1000 and {this_year}."})
        b, d = data.get("birth_year"), data.get("death_year")
        if b and d and d < b:
            raise serializers.ValidationError({"death_year": "Death can't come before birth."})
        return data


class LogSerializer(serializers.ModelSerializer):
    class Meta:
        model = FamilyHistoryLog
        fields = ["id", "date", "kind", "count", "note"]

    def validate_date(self, d):
        if d > timezone.localdate():
            raise serializers.ValidationError("Log work after you've done it.")
        return d


def _totals(qs):
    rows = dict(qs.values_list("kind").annotate(t=Sum("count")).values_list("kind", "t"))
    return {k: rows.get(k, 0) for k in KINDS}


class FamilyHistory(APIView):
    """GET /api/family/ my tree, my log and totals, and this month's totals for my gathering place ·
    POST {date, kind, count, note?} log work"""

    permission_classes = PERMS

    def get(self, request):
        user = request.user
        logs = FamilyHistoryLog.objects.filter(user=user)
        place = user.home_gathering_place
        community = None
        if place:
            today = timezone.localdate()
            month = FamilyHistoryLog.objects.filter(gathering_place=place, date__year=today.year, date__month=today.month)
            community = {"name": place.name, "month": _totals(month),
                         "members": month.aggregate(n=Count("user", distinct=True))["n"]}
        tree = Ancestor.objects.filter(user=user)
        return Response({
            "ancestors": AncestorSerializer(tree, many=True).data,
            "totals": _totals(logs),
            "temple_done": tree.filter(temple_done=True).count(),
            "log": LogSerializer(logs[:30], many=True).data,
            "community": community,
        })

    def post(self, request):
        user = request.user
        if user.status not in (User.Status.ACTIVE, User.Status.LIMITED):
            return Response({"detail": "Your account can't log work right now."}, status=400)
        if user.home_gathering_place is None:
            return Response({"detail": "Choose your gathering place in your profile first."}, status=400)
        s = LogSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        entry = s.save(user=user, gathering_place=user.home_gathering_place)
        return Response(LogSerializer(entry).data, status=status.HTTP_201_CREATED)


class FamilyLogEntry(APIView):
    """DELETE /api/family/log/<id>/ remove one of my entries"""

    permission_classes = PERMS

    def delete(self, request, pk):
        get_object_or_404(FamilyHistoryLog, pk=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AncestorSlot(APIView):
    """PUT /api/family/ancestors/<position>/ add or change the person at that spot · DELETE clear it"""

    permission_classes = PERMS

    def put(self, request, position):
        if not 2 <= position <= Ancestor.MAX_POSITION:
            return Response({"detail": "That spot isn't on the chart."}, status=404)
        existing = Ancestor.objects.filter(user=request.user, position=position).first()
        s = AncestorSerializer(existing, data=request.data)
        s.is_valid(raise_exception=True)
        person = s.save(user=request.user, position=position)
        return Response(AncestorSerializer(person).data)

    def delete(self, request, position):
        Ancestor.objects.filter(user=request.user, position=position).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
