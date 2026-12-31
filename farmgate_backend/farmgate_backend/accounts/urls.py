from django.urls import path
from . import views


urlpatterns = [
    path('csrf/', views.CsrfTokenView.as_view()),
    path('logout/', views.LogoutView.as_view()),
    path('register/', views.RegisterView.as_view()),
    path('farmer/send-otp/', views.FarmerSendOTPView.as_view()),
    path('farmer/verify-otp/', views.FarmerVerifyOTPView.as_view()),
    path('google/', views.GoogleOAuthView.as_view()),
    path('login/', views.LoginView.as_view()),
    path('profile/', views.ProfileView.as_view()),
    path('farmers/', views.FarmerListView.as_view()),
    path('farmers/<int:pk>/delivery/', views.FarmerDeliveryOptionsView.as_view()),
    path('farmers/<int:pk>/', views.FarmerDetailView.as_view()),
    path('token/refresh/', views.CookieTokenRefreshView.as_view()),
]
