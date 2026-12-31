from django.conf import settings
from django.middleware.csrf import CsrfViewMiddleware
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication


class CookieJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        if self.get_header(request) is not None:
            return super().authenticate(request)

        raw_token = request.COOKIES.get(settings.AUTH_ACCESS_COOKIE)
        if not raw_token:
            return None

        validated_token = self.get_validated_token(raw_token)
        user = self.get_user(validated_token)
        self.enforce_csrf(request)
        return user, validated_token

    @staticmethod
    def enforce_csrf(request):
        http_request = request._request
        check = CsrfViewMiddleware(lambda req: None)
        check.process_request(http_request)
        reason = check.process_view(http_request, None, (), {})
        if reason:
            raise PermissionDenied(f'CSRF verification failed: {reason}')
