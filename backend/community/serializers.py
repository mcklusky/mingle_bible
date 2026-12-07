from rest_framework import serializers

from common.images import ImageUploadField

from .models import Comment, Post, Reaction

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

    class Meta:
        model = Post
        fields = [
            "id", "feed_type", "feed_id", "author", "text", "images", "upload_images", "status",
            "is_announcement", "is_pinned", "comment_count", "reactions", "my_reaction", "created_at",
        ]
        read_only_fields = ["status", "is_announcement", "is_pinned"]

    def get_reactions(self, post):
        return {t: getattr(post, f"n_{t}", 0) for t in Reaction.Type.values}

    def validate(self, data):
        if not data.get("text", "").strip() and not data.get("upload_images"):
            raise serializers.ValidationError("Write something or add a photo.")
        return data


class CommentSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    text = serializers.CharField(max_length=1000)

    class Meta:
        model = Comment
        fields = ["id", "post", "author", "text", "created_at"]
        read_only_fields = ["post"]

    def validate_text(self, value):
        if not value.strip():
            raise serializers.ValidationError("Write a comment first.")
        return value.strip()


class ReactionSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=Reaction.Type.choices)
