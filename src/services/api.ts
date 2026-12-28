import axios from 'axios';
import {
  User,
  Car,
  Booking,
  Notification,
  DashboardStats,
  PaymentMethod,
  CarReview,
  PublicCarReviews
} from '../types';

const API_BASE_URL = '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Crucial for HTTP-only cookie transport
  headers: {
    'Content-Type': 'application/json'
  }
});

// 1. Authentication Services
export const authService = {
  register: async (data: any) => {
    const res = await api.post<{ message: string; user: User }>('/auth/register', data);
    return res.data;
  },
  login: async (data: any) => {
    const res = await api.post<{ message: string; user: User }>('/auth/login', data);
    return res.data;
  },
  adminLogin: async (data: any) => {
    const res = await api.post<{ message: string; user: User }>('/auth/admin-login', data);
    return res.data;
  },
  logout: async () => {
    const res = await api.post<{ message: string }>('/auth/logout');
    return res.data;
  },
  getProfile: async () => {
    const res = await api.get<{ user: User }>('/auth/profile');
    return res.data.user;
  },
  getAdminProfile: async () => {
    const res = await api.get<{ user: User }>('/auth/admin-profile');
    return res.data.user;
  },
  getSessionProfile: async () => {
    const res = await api.get<{ user: User | null; admin: User | null }>('/auth/session');
    return res.data;
  }
};

// 2. Car Fleet Services
const toCarFormData = (
  data: object,
  imageFile?: File,
  photos: File[] = [],
  removedPhotos: string[] = []
) => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && value !== null) {
      formData.append(key, String(value));
    }
  }
  if (imageFile) {
    formData.append('image', imageFile);
  }
  photos.forEach((file) => formData.append('photos', file));
  if (removedPhotos.length > 0) {
    formData.append('removedPhotos', JSON.stringify(removedPhotos));
  }
  return formData;
};

export const carService = {
  // Public user search with overlapping date check
  searchCars: async (params: { fromDate?: string; toDate?: string; type?: string; transmission?: string }) => {
    const res = await api.get<{ cars: Car[] }>('/cars', { params });
    return res.data.cars;
  },
  // Admin Fleet CRUD
  adminCreate: async (data: Omit<Car, 'id'>, imageFile?: File, photos?: File[]) => {
    const res = await api.post<{ message: string; car: Car }>(
      '/admin/cars',
      toCarFormData(data, imageFile, photos),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return res.data;
  },
  adminList: async () => {
    const res = await api.get<{ cars: Car[] }>('/admin/cars');
    return res.data.cars;
  },
  adminUpdate: async (
    id: string,
    data: Partial<Car>,
    imageFile?: File,
    photos?: File[],
    removedPhotos?: string[]
  ) => {
    const res = await api.put<{ message: string; car: Car }>(
      `/admin/cars/${id}`,
      toCarFormData(data, imageFile, photos, removedPhotos),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return res.data;
  },
  adminDelete: async (id: string) => {
    const res = await api.delete<{ message: string }>(`/admin/cars/${id}`);
    return res.data;
  }
};

// 3. Booking Services
export const bookingService = {
  create: async (data: FormData) => {
    const res = await api.post<{ message: string; booking: Booking }>('/bookings', data, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return res.data;
  },
  getDetails: async (id: string) => {
    const res = await api.get<{ booking: Booking }>(`/bookings/${id}`);
    return res.data.booking;
  },
  getActive: async () => {
    const res = await api.get<{ booking: Booking | null }>('/bookings/active');
    return res.data.booking;
  },
  getHistory: async () => {
    const res = await api.get<{ bookings: Booking[] }>('/bookings/history');
    return res.data.bookings;
  },
  submitReview: async (id: string, data: { rating: number; comment: string }) => {
    const res = await api.post<{ message: string; review: CarReview }>(`/bookings/${id}/review`, data);
    return res.data;
  },
  pay: async (id: string, data: { method: 'UPI' | 'Card' | 'Cash'; amount: number }) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/bookings/${id}/payment`, data);
    return res.data;
  },
  createRazorpayOrder: async (id: string) => {
    const res = await api.post<{ orderId: string; amount: number; currency: string; keyId: string; mode: string }>(`/bookings/${id}/razorpay-order`);
    return res.data;
  },
  verifyRazorpayPayment: async (id: string, data: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
    payment_method?: PaymentMethod;
    method?: PaymentMethod;
    paymentMethod?: PaymentMethod;
  }) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/bookings/${id}/verify-payment`, data);
    return res.data;
  },
  createBalanceRazorpayOrder: async (id: string) => {
    const res = await api.post<{ orderId: string; amount: number; currency: string; keyId: string; mode: string }>(`/bookings/${id}/balance/razorpay-order`);
    return res.data;
  },
  verifyBalanceRazorpayPayment: async (id: string, data: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => {
    const res = await api.post<{ message: string }>(`/bookings/${id}/balance/verify-payment`, data);
    return res.data;
  },
  // Admin Booking Operations
  adminList: async (params?: { dateFilter?: string; status?: string; startDate?: string; endDate?: string }) => {
    const res = await api.get<{ bookings: Booking[] }>('/admin/bookings', { params });
    return res.data.bookings;
  },
  adminApprove: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/approve`);
    return res.data;
  },
  adminReopen: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/reopen`);
    return res.data;
  },
  adminReject: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/reject`);
    return res.data;
  },
  adminSetDiscount: async (id: string, data: { discountType: 'NONE' | 'FIXED' | 'PERCENTAGE'; discountValue: number }) => {
    const res = await api.put<{ message: string; booking: Booking; amounts: { subtotal: number; discountAmount: number; taxAmount: number; totalAmount: number } }>(`/admin/bookings/${id}/discount`, data);
    return res.data;
  },
  adminSetAdvance: async (id: string, advanceAmount: number | null) => {
    const res = await api.put<{
      message: string;
      booking: Booking;
      amounts: { totalAmount: number; advanceAmount: number; balanceAmount: number };
    }>(`/admin/bookings/${id}/advance`, { advanceAmount });
    return res.data;
  },
  adminMarkBalancePaymentReceived: async (id: string, method: PaymentMethod) => {
    const res = await api.post<{ message: string }>(`/admin/bookings/${id}/balance/mark-paid`, { method });
    return res.data;
  },
  adminExportInvoices: async (month: string) => {
    const res = await api.get<Blob>('/admin/invoices/export', { params: { month }, responseType: 'blob' });
    return res.data;
  },
  adminConfirmCash: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/confirm-cash`);
    return res.data;
  },
  adminMarkPaymentReceived: async (id: string, method: PaymentMethod) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/mark-paid`, { method });
    return res.data;
  },
  adminStartTrip: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/start-trip`);
    return res.data;
  },
  adminExtendTrip: async (id: string, additionalDays: number) => {
    const res = await api.post<{
      message: string;
      booking: Booking;
      extension: NonNullable<Booking['extensions']>[number];
    }>(`/admin/bookings/${id}/extend-trip`, { additionalDays });
    return res.data;
  },
  adminMarkTripExtensionPaid: async (id: string, extensionId: string, method: PaymentMethod) => {
    const res = await api.post<{ message: string }>(
      `/admin/bookings/${id}/extensions/${extensionId}/mark-paid`,
      { method }
    );
    return res.data;
  },
  adminEndTrip: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/end-trip`);
    return res.data;
  },
  adminClose: async (id: string) => {
    const res = await api.post<{ message: string; booking: Booking }>(`/admin/bookings/${id}/close`);
    return res.data;
  },
  adminDelete: async (id: string) => {
    const res = await api.delete<{ message: string }>(`/admin/bookings/${id}`);
    return res.data;
  }
};

export const reviewService = {
  getPublicForCar: async (carId: string) => {
    const res = await api.get<PublicCarReviews>(`/cars/${encodeURIComponent(carId)}/reviews`);
    return res.data;
  },
  adminList: async (status: 'ALL' | CarReview['status'] = 'PENDING') => {
    const res = await api.get<{ reviews: CarReview[] }>('/admin/reviews', { params: { status } });
    return res.data.reviews;
  },
  adminModerate: async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const res = await api.put<{ message: string; review: CarReview }>(
      `/admin/reviews/${encodeURIComponent(id)}/moderation`,
      { status }
    );
    return res.data;
  }
};

// 4. Notification Services
export const notificationService = {
  getUserAlerts: async () => {
    const res = await api.get<{ notifications: Notification[] }>('/notifications/user');
    return res.data.notifications;
  },
  getAdminAlerts: async () => {
    const res = await api.get<{ notifications: Notification[] }>('/notifications/admin');
    return res.data.notifications;
  }
};

// 5. Admin Dashboard Services
export const adminDashboardService = {
  getStats: async () => {
    const res = await api.get<{
      stats: DashboardStats;
      charts: {
        revenueChart: any[];
        bookingChart: any[];
        vehicleChart: any[];
      };
    }>('/admin/dashboard');
    return res.data;
  }
};

export default api;
