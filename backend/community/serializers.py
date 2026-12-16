from rest_framework import serializers

from common.images import ImageUploadField

from .models import Comment, Group, GroupJoinRequest, GroupMembership, Post, Reaction

MAX_IMAGES = 4


class AuthorSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    display_name = serializers.CharField()
    photo = serializers.ImageField()


class PostImageSerializer(serializers.Serializer):
    url = serializers.ImageField(source="file")
    width = serializers.IntegerField()
    height = serializers.IntegerField()


class PostSerializer(serializers.ModelSerializer):
    """Counts and my_reaction come from annotations in PostViewSet.get_queryset."""

    author = AuthorSerializer(read_only=True)
    images = PostImageSerializer(many=True, read_only=True)
    upload_images = serializers.ListField(
        child=ImageUploadField(max_px=1280), max_length=MAX_IMAGES, required=False, write_only=True
    )
    text = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    comment_count = serializers.IntegerField(read_only=True)
    reactions = serializers.SerializerMethodField()
    my_reaction = serializers.CharField(read_only=True, allow_null=True)
    latest_comments = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = [
            "id", "feed_type", "feed_id", "author", "topic", "title", "text", "images", "upload_images", "status",
            "is_announcement", "is_pinned", "comment_count", "reactions", "my_reaction", "latest_comments", "created_at",
        ]
        read_only_fields = ["status", "is_pinned"]

    def get_latest_comments(self, post):
        latest = getattr(post, "latest_comments", [])
        return CommentSerializer(list(reversed(latest)), many=True, context=self.context).data

    def get_reactions(self, post):
        return {t: getattr(post, f"n_{t}", 0) for t in Reaction.Type.values}

    def validate(self, data):
        if not data.get("text", "").strip() and not data.get("upload_images"):
            raise serializers.ValidationError("Write something or add a photo.")
        if data.get("topic") and not data.get("title", "").strip():
            raise serializers.ValidationError({"title": "Give it a title, e.g. this week's reading."})
        return data


class CommentSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    text = serializers.CharField(max_length=1000)
    parent = serializers.UUIDField(source="parent_id", required=False, allow_null=True)
    like_count = serializers.IntegerField(read_only=True, default=0)
    liked = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Comment
        fields = ["id", "post", "author", "text", "parent", "like_count", "liked", "created_at"]
        read_only_fields = ["post"]

    def validate_text(self, value):
        if not value.strip():
            raise serializers.ValidationError("Write a comment first.")
        return value.strip()


class ReactionSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=Reaction.Type.choices)


class PinSerializer(serializers.Serializer):
    pinned = serializers.BooleanField()


class GroupSerializer(serializers.ModelSerializer):
    """member_count, my_role and can_manage come from annotations in GroupViewSet.get_queryset."""

    gathering_place_name = serializers.CharField(source="gathering_place.name", read_only=True)
    name = serializers.CharField(max_length=80)
    description = serializers.CharField(max_length=1000, allow_blank=True, required=False)
    member_count = serializers.IntegerField(read_only=True)
    my_role = serializers.CharField(read_only=True, allow_null=True)
    my_join_request_status = serializers.CharField(read_only=True, allow_null=True)
    can_manage = serializers.BooleanField(read_only=True)

    class Meta:
        model = Group
        fields = [
            "id", "gathering_place", "gathering_place_name", "name", "description", "cover_image",
            "is_active", "is_private", "member_count", "my_role", "my_join_request_status", "can_manage", "created_at",
        ]
        read_only_fields = ["cover_image"]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Give the group a name.")
        return value

    def validate(self, data):
        place = data.get("gathering_place", getattr(self.instance, "gathering_place", None))
        name = data.get("name", getattr(self.instance, "name", None))
        clash = Group.objects.filter(gathering_place=place, name__iexact=name)
        if self.instance:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError({"name": "There is already a group with this name here."})
        return data


class GroupMemberSerializer(serializers.ModelSerializer):
    user = AuthorSerializer()

    class Meta:
        model = GroupMembership
        fields = ["user", "role", "created_at"]


class GroupRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=GroupMembership.Role.choices)


class GroupCoverSerializer(serializers.Serializer):
    cover_image = ImageUploadField(max_px=1200)


class GroupJoinRequestSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    approve = serializers.BooleanField()


class GroupJoinReviewSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    display_name = serializers.CharField(source="user.display_name", read_only=True)
    photo = serializers.ImageField(source="user.photo", read_only=True)

    class Meta:
        model = GroupJoinRequest
        fields = ["id", "user_id", "display_name", "photo", "status", "created_at"]
