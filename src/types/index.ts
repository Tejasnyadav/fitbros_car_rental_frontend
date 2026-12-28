export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'CUSTOMER' | 'ADMIN';
  createdAt?: string;
  updatedAt?: string;
}

export interface Car {
  id: string;
  name: string;
  type: 'Hatchback' | 'Sedan' | 'SUV' | 'Luxury';
  transmission: 'Manual' | 'Automatic';
  fuelType?: 'Petrol' | 'Diesel' | null;
  seatingCapacity?: number | null;
  displayOrder?: number | null;
  pricePerDay: number;
  image: string;
  photos?: string[];
  leftImage?: string | null;
  rightImage?: string | null;
  rearImage?: string | null;
  interiorImage?: string | null;
  status: 'AVAILABLE' | 'MAINTENANCE';
  isAvailable?: boolean; // dynamic from catalog search
  availabilityMessage?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type BookingStatus =
  | 'PENDING_ADMIN_APPROVAL'
  | 'REJECTED'
  | 'EXPIRED'
  | 'APPROVED_PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CLOSED';

export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'FAILED';
export type CarReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface CarReview {
  id: string;
  bookingId: string;
  carId: string;
  userId: string;
  rating: number;
  comment: string;
  status: CarReviewStatus;
  createdAt: string;
  updatedAt?: string;
  user?: Pick<User, 'id' | 'name' | 'email'>;
  car?: Pick<Car, 'id' | 'name' | 'image'>;
  booking?: Pick<Booking, 'id' | 'fromDate' | 'toDate'>;
}

export interface PublicCarReview {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  user: Pick<User, 'name'>;
}

export interface PublicCarReviews {
  reviews: PublicCarReview[];
  averageRating: number | null;
  reviewCount: number;
}

export interface Booking {
  id: string;
  userId: string;
  user?: User;
  carId: string;
  car: Car;
  fromDate: string;
  toDate: string;
  destination: string;
  purpose: string;
  members: number;
  pickupLocation: string;
  discountType?: 'NONE' | 'FIXED' | 'PERCENTAGE' | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  advanceAmount?: number | null;
  status: BookingStatus;
  documents?: Document;
  agreement?: Agreement;
  payment?: Payment;
  balancePayment?: BalancePayment | null;
  invoice?: Invoice;
  review?: CarReview | null;
  extensions?: BookingExtension[];
  createdAt: string;
  updatedAt: string;
}

export interface BookingExtension {
  id: string;
  bookingId: string;
  previousToDate: string;
  extendedToDate: string;
  additionalDays: number;
  dailyRate: number;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paymentStatus: 'DUE' | 'PAID';
  paymentMethod?: PaymentMethod | null;
  paidAt?: string | null;
  createdAt: string;
}

export interface Document {
  id: string;
  bookingId: string;
  license: string;
  aadhaar: string;
  pan: string;
  selfie: string;
  licenseContentType?: string | null;
  aadhaarContentType?: string | null;
  panContentType?: string | null;
  selfieContentType?: string | null;
}

export interface Agreement {
  id: string;
  bookingId: string;
  signature: string; // Base64 data URL
  pdfUrl?: string;
}

export type PaymentMethod = 'UPI' | 'Card' | 'Cash' | 'Wallet' | 'NetBanking' | 'EMI' | 'PayLater' | 'Other' | 'Unknown';

export interface Payment {
  id: string;
  bookingId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  createdAt: string;
}

export interface BalancePayment {
  id: string;
  bookingId: string;
  amount: number;
  method?: PaymentMethod | null;
  status: PaymentStatus;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  createdAt: string;
  paidAt?: string | null;
}

export interface Invoice {
  id: string;
  bookingId: string;
  invoiceNumber: string;
  subtotal?: number | null;
  discountAmount?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  dailyRate?: number | null;
  rentalDays?: number | null;
  issuedAt?: string | null;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type?: string;
  date: string;
}

export interface DashboardStats {
  activeBookings: number;
  currentCarsOnRoad: number;
  monthlyRevenue: number;
  totalRevenue: number;
  totalCars: number;
  pendingApprovals: number;
  completedTrips: number;
  monthlyBookings: number;
  mostBooked?: { name: string; count: number };
  leastBooked?: { name: string; count: number };
  userDetails?: {
    id: string;
    name: string;
    email: string;
    phone: string;
    bookingsCount: number;
    totalSpend: number;
  }[];
}

export interface ChartDataPoint {
  name: string;
  [key: string]: string | number;
}
