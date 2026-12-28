'use client';

import React, { useState, useEffect } from 'react';
import { isAxiosError } from 'axios';
import { useRouter } from 'next/navigation';
import { bookingService } from '../../services/api';
import { Booking, Notification } from '../../types';
import { printBookingInvoice } from '../../utils/invoice';
import { Award, AlertTriangle, CreditCard, QrCode, FileText, CheckCircle2, ChevronRight, HelpCircle, Users, Star } from 'lucide-react';

import { useAuth } from '../../context/AuthContext';

const roundCurrency = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export default function UserDashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [bookingHistory, setBookingHistory] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Payment states
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'Cash'>('UPI');
  const [paying, setPaying] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [payingBalanceId, setPayingBalanceId] = useState<string | null>(null);
  const [balancePaymentError, setBalancePaymentError] = useState<string | null>(null);
  const [balancePaymentErrorBookingId, setBalancePaymentErrorBookingId] = useState<string | null>(null);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: number; comment: string }>>({});
  const [reviewSubmittingId, setReviewSubmittingId] = useState<string | null>(null);
  const [reviewErrors, setReviewErrors] = useState<Record<string, string>>({});

  const fetchDashboardData = async () => {
    try {
      const [active, history] = await Promise.all([
        bookingService.getActive(),
        bookingService.getHistory()
      ]);
      setActiveBooking(active);
      setBookingHistory(history);
    } catch (err) {
      console.error('Failed to load dashboard data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && user) {
      fetchDashboardData();
    }

    // Load Razorpay Checkout SDK Script
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    document.body.appendChild(script);

    return () => {
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, [authLoading, user]);

  const handlePay = async () => {
    if (!activeBooking) return;
    setPaying(true);
    setPaymentError(null);

    // Calculate total
    const diff = new Date(activeBooking.toDate).getTime() - new Date(activeBooking.fromDate).getTime();
    const days = Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
    const subtotal = roundCurrency(activeBooking.car.pricePerDay * days);
    const discountAmount = activeBooking.discountAmount || 0;
    const total = roundCurrency(subtotal - discountAmount + roundCurrency((subtotal - discountAmount) * 0.05));

    if (paymentMethod === 'Cash') {
      try {
        await bookingService.pay(activeBooking.id, {
          method: 'Cash',
          amount: total
        });
        await fetchDashboardData();
      } catch (err: any) {
        setPaymentError(err.response?.data?.message || 'Payment processing failed.');
      } finally {
        setPaying(false);
      }
      return;
    }

    // Razorpay Flow
    if (!(window as any).Razorpay) {
      setPaymentError('Razorpay payment gateway is loading, please try again in a moment.');
      setPaying(false);
      return;
    }

    try {
      // 1. Create Razorpay order on backend
      const orderData = await bookingService.createRazorpayOrder(activeBooking.id);
      const frontendKey = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '').trim();
      const backendKey = (orderData.keyId || '').trim();
      const selectedKey = frontendKey || backendKey;

      if (!selectedKey) {
        setPaymentError('Razorpay public key is missing. Check the frontend environment configuration.');
        setPaying(false);
        return;
      }

      if (frontendKey && backendKey && frontendKey !== backendKey) {
        console.warn('Razorpay key mismatch between frontend and backend environment. Using the frontend key, but you should align both to the same test/live mode.');
      }

      // 2. Setup checkout options
      const options = {
        key: selectedKey,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'FitBros Car Rental',
        description: `Rental Payment for ${activeBooking.car.name}`,
        order_id: orderData.orderId,
        handler: async (response: any) => {
          setPaying(true);
          try {
            const selectedMethod = paymentMethod === 'UPI' ? 'UPI' : 'Card';
            await bookingService.verifyRazorpayPayment(activeBooking.id, {
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature,
              payment_method: selectedMethod,
              method: selectedMethod,
              paymentMethod: selectedMethod
            });
            await fetchDashboardData();
          } catch (verifErr: any) {
            setPaymentError(verifErr.response?.data?.message || 'Payment verification failed.');
          } finally {
            setPaying(false);
          }
        },
        prefill: {
          name: activeBooking.user?.name || '',
          email: activeBooking.user?.email || '',
          contact: activeBooking.user?.phone 
            ? activeBooking.user.phone.replace(/[^0-9]/g, '').slice(-10) 
            : '9999999999'
        },
        theme: {
          color: '#FACC15'
        },
        modal: {
          ondismiss: () => {
            setPaying(false);
          }
        }
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (err: any) {
      setPaymentError(err.response?.data?.message || 'Failed to initiate online checkout.');
      setPaying(false);
    }
  };

  const handlePayBalance = async (booking: Booking) => {
    if (payingBalanceId || booking.balancePayment?.status !== 'PENDING') return;
    setPayingBalanceId(booking.id);
    setBalancePaymentError(null);
    setBalancePaymentErrorBookingId(null);

    if (!(window as any).Razorpay) {
      setBalancePaymentError('Razorpay payment gateway is loading, please try again in a moment.');
      setBalancePaymentErrorBookingId(booking.id);
      setPayingBalanceId(null);
      return;
    }

    try {
      const orderData = await bookingService.createBalanceRazorpayOrder(booking.id);
      const frontendKey = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '').trim();
      const backendKey = (orderData.keyId || '').trim();
      const selectedKey = frontendKey || backendKey;

      if (!selectedKey) {
        setBalancePaymentError('Razorpay public key is missing. Check the frontend environment configuration.');
        setBalancePaymentErrorBookingId(booking.id);
        setPayingBalanceId(null);
        return;
      }

      const options = {
        key: selectedKey,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'FitBros Car Rental',
        description: `Remaining balance for ${booking.car.name}`,
        order_id: orderData.orderId,
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await bookingService.verifyBalanceRazorpayPayment(booking.id, response);
            await fetchDashboardData();
          } catch (error: unknown) {
            const message = isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
            setBalancePaymentError(message || 'Balance payment verification failed.');
            setBalancePaymentErrorBookingId(booking.id);
          } finally {
            setPayingBalanceId(null);
          }
        },
        prefill: {
          name: booking.user?.name || '',
          email: booking.user?.email || '',
          contact: booking.user?.phone
            ? booking.user.phone.replace(/[^0-9]/g, '').slice(-10)
            : '9999999999'
        },
        theme: { color: '#FACC15' },
        modal: {
          ondismiss: () => setPayingBalanceId(null)
        }
      };

      const razorpay = new (window as any).Razorpay(options);
      razorpay.open();
    } catch (error: unknown) {
      const message = isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
      setBalancePaymentError(message || 'Failed to initiate balance payment.');
      setBalancePaymentErrorBookingId(booking.id);
      setPayingBalanceId(null);
    }
  };

  const getTimelineSteps = (status: Booking['status']) => {
    // Defines step labels and maps if complete
    const steps = [
      { key: 'SUBMITTED', label: 'Request Submitted', isComplete: true },
      { key: 'VERIFIED', label: 'KYC Verification', isComplete: ['APPROVED_PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CLOSED'].includes(status) },
      { key: 'PAID', label: 'Payment Unlock', isComplete: status === 'CONFIRMED' || status === 'ACTIVE' || status === 'COMPLETED' || status === 'CLOSED' },
      { key: 'ACTIVE', label: 'Active Trip', isComplete: status === 'ACTIVE' || status === 'COMPLETED' || status === 'CLOSED' },
      { key: 'CLOSED', label: 'Completed & Checked', isComplete: status === 'CLOSED' }
    ];
    return steps;
  };

  const rentalSubtotal = activeBooking
    ? roundCurrency(activeBooking.car.pricePerDay * Math.max(1, Math.ceil((new Date(activeBooking.toDate).getTime() - new Date(activeBooking.fromDate).getTime()) / (1000 * 60 * 60 * 24))))
    : 0;
  const rentalDiscount = activeBooking?.discountAmount || 0;
  const rentalTax = roundCurrency((rentalSubtotal - rentalDiscount) * 0.05);
  const rentalTotal = roundCurrency(rentalSubtotal - rentalDiscount + rentalTax);
  const initialPaymentDue = activeBooking
    ? activeBooking.advanceAmount ?? rentalTotal
    : rentalTotal;

  const downloadReceiptMock = (booking: Booking) => {
    if (!booking.invoice) {
      alert('An invoice is available after payment has been completed.');
      return;
    }
    if (!printBookingInvoice(booking)) {
      alert('Please allow pop-ups to print or save the invoice.');
    }
  };

  const submitReview = async (booking: Booking) => {
    const draft = reviewDrafts[booking.id] ?? {
      rating: booking.review?.rating ?? 5,
      comment: booking.review?.comment ?? ''
    };
    setReviewSubmittingId(booking.id);
    setReviewErrors((current) => ({ ...current, [booking.id]: '' }));
    try {
      const response = await bookingService.submitReview(booking.id, draft);
      setBookingHistory((current) => current.map((item) =>
        item.id === booking.id ? { ...item, review: response.review } : item
      ));
      setReviewDrafts((current) => ({ ...current, [booking.id]: draft }));
    } catch (error: unknown) {
      const message = isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
      setReviewErrors((current) => ({
        ...current,
        [booking.id]: message || 'Failed to submit your review. Please try again.'
      }));
    } finally {
      setReviewSubmittingId(null);
    }
  };

  if (authLoading || (user && loading)) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#0A0A0A] text-white">
        <span>Retrieving customer booking dashboard...</span>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex-1 bg-[#0A0A0A] py-8 sm:py-12 px-4 sm:px-6 md:px-12 max-w-6xl mx-auto w-full flex flex-col gap-8 sm:gap-10">
      
      {/* 1. Active Booking Status tracking stepper */}
      {activeBooking ? (
        <div className="flex flex-col gap-6">
          <h2 className="font-luxury font-bold text-xl text-white tracking-wide">Active Booking Status</h2>
          
          <div className="glass-panel rounded-2xl p-4 sm:p-6 md:p-8 border border-white/5 grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
            
            {/* Timeline Column */}
            <div className="lg:col-span-2 flex flex-col gap-6">
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <span className="text-xs text-gray-400 font-semibold">Booking Ref: #{activeBooking.id.substring(18)}</span>
                <span className={`text-[10px] uppercase font-extrabold px-3 py-1 rounded-full ${
                  activeBooking.status === 'PENDING_ADMIN_APPROVAL' ? 'bg-yellow-400/10 text-yellow-400 border border-yellow-400/20' :
                  activeBooking.status === 'REJECTED' || activeBooking.status === 'EXPIRED' ? 'bg-red-500/10 text-red-500 border border-red-500/20' :
                  'bg-green-500/10 text-green-500 border border-green-500/20'
                }`}>
                  {activeBooking.status.replace(/_/g, ' ')}
                </span>
              </div>

              {/* Vertical stepper for tracking progress */}
              <div className="flex flex-col gap-6 relative pl-6 border-l border-neutral-800">
                {getTimelineSteps(activeBooking.status).map((step, idx) => (
                  <div key={idx} className="relative flex items-start gap-4">
                    {/* Circle checkpoint */}
                    <div className={`absolute -left-[31px] w-4 h-4 rounded-full border-2 transition-colors ${
                      step.isComplete 
                        ? 'bg-yellow-400 border-yellow-400 shadow-sm shadow-yellow-400/25' 
                        : 'bg-[#0A0A0A] border-neutral-700'
                    }`}></div>
                    
                    <div>
                      <p className={`text-xs font-bold ${step.isComplete ? 'text-white' : 'text-gray-500'}`}>
                        {step.label}
                      </p>
                      {idx === 1 && activeBooking.status === 'PENDING_ADMIN_APPROVAL' && (
                        <p className="text-[10px] text-gray-400 mt-0.5">Admin verifying driving license & KYC papers...</p>
                      )}
                      {idx === 2 && activeBooking.status === 'APPROVED_PENDING_PAYMENT' && (
                        <p className="text-[10px] text-yellow-400 font-semibold mt-0.5">KYC approved! Complete checkout payment below.</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Car Summary Column */}
            <div className="glass-panel rounded-xl overflow-hidden border border-white/5 flex flex-col justify-between">
              <div className="h-32 bg-neutral-900 overflow-hidden">
                <img 
                  src={activeBooking.car.image} 
                  alt={activeBooking.car.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <h4 className="text-sm font-bold text-white">{activeBooking.car.name}</h4>
                  <p className="text-[10px] text-gray-400 capitalize font-semibold mt-1">
                    Pickup: {activeBooking.pickupLocation}
                  </p>
                  <p className="text-[10px] text-gray-500 font-medium mt-0.5">
                    {new Date(activeBooking.fromDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} to {new Date(activeBooking.toDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                </div>

                {activeBooking.invoice && (
                  <button 
                    onClick={() => downloadReceiptMock(activeBooking)}
                    className="w-full py-2.5 bg-white/5 border border-white/10 hover:border-yellow-400/50 hover:bg-yellow-400/10 text-gray-200 hover:text-yellow-400 rounded-lg text-[10px] font-extrabold uppercase tracking-widest transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> Download Invoice
                  </button>
                )}
              </div>
            </div>

          </div>

          {/* 2. Unlocked Payment Portal interface */}
          {activeBooking.status === 'APPROVED_PENDING_PAYMENT' && (
            <div className="glass-panel rounded-2xl p-4 sm:p-6 md:p-8 border border-yellow-400/10 animate-in fade-in slide-in-from-bottom duration-250">
              <h3 className="font-luxury font-bold text-lg text-white border-b border-white/5 pb-3 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-yellow-400" /> Unlock Vehicle - Make Payment
              </h3>
              
              <p className="text-xs text-gray-400 mt-2 font-medium">
                Admin approved your request. Choose a payment method below to activate the reservation.
              </p>

              <div className="mt-5 rounded-xl border border-white/5 bg-[#0A0A0A] p-4 text-xs">
                <div className="flex justify-between py-1.5 text-gray-400">
                  <span>Rental subtotal</span><span>₹{rentalSubtotal.toFixed(2)}</span>
                </div>
                {rentalDiscount > 0 && (
                  <div className="flex justify-between py-1.5 text-green-400">
                    <span>Admin discount</span><span>-₹{rentalDiscount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between py-1.5 text-gray-400">
                  <span>Tax (5%)</span><span>₹{rentalTax.toFixed(2)}</span>
                </div>
                <div className="mt-2 flex justify-between border-t border-white/10 pt-3 font-bold text-white">
                  <span>Full booking total</span><span className="text-yellow-400">₹{rentalTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1.5 font-bold text-white">
                  <span>Due before trip</span><span>₹{initialPaymentDue.toFixed(2)}</span>
                </div>
                {rentalTotal > initialPaymentDue && (
                  <div className="flex justify-between text-gray-400">
                    <span>Remaining balance after trip</span>
                    <span>₹{(rentalTotal - initialPaymentDue).toFixed(2)}</span>
                  </div>
                )}
              </div>

              {paymentError && (
                <div className="mt-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
                  {paymentError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                {/* UPI Option */}
                <button
                  type="button"
                  onClick={() => setPaymentMethod('UPI')}
                  className={`p-4 rounded-xl border flex items-center gap-3 text-left transition-all cursor-pointer ${
                    paymentMethod === 'UPI' 
                      ? 'border-yellow-400 bg-yellow-400/5 text-yellow-400' 
                      : 'border-white/5 bg-[#171717]/50 text-gray-400 hover:border-white/10'
                  }`}
                >
                  <QrCode className="w-5 h-5" />
                  <div>
                    <p className="text-xs font-bold text-white">Pay via UPI</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">Instant confirmation</p>
                  </div>
                </button>

                {/* Card Option */}
                <button
                  type="button"
                  onClick={() => setPaymentMethod('Card')}
                  className={`p-4 rounded-xl border flex items-center gap-3 text-left transition-all cursor-pointer ${
                    paymentMethod === 'Card' 
                      ? 'border-yellow-400 bg-yellow-400/5 text-yellow-400' 
                      : 'border-white/5 bg-[#171717]/50 text-gray-400 hover:border-white/10'
                  }`}
                >
                  <CreditCard className="w-5 h-5" />
                  <div>
                    <p className="text-xs font-bold text-white">Credit / Debit Card</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">Instant checkout</p>
                  </div>
                </button>

                {/* Cash Option */}
                <button
                  type="button"
                  onClick={() => setPaymentMethod('Cash')}
                  className={`p-4 rounded-xl border flex items-center gap-3 text-left transition-all cursor-pointer ${
                    paymentMethod === 'Cash' 
                      ? 'border-yellow-400 bg-yellow-400/5 text-yellow-400' 
                      : 'border-white/5 bg-[#171717]/50 text-gray-400 hover:border-white/10'
                  }`}
                >
                  <Users className="w-5 h-5" />
                  <div>
                    <p className="text-xs font-bold text-white">Cash / Pay at Hub</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">Manual admin confirmation</p>
                  </div>
                </button>
              </div>

              {/* Payment details screen */}
              <div className="mt-6 p-5 bg-[#0A0A0A] rounded-xl border border-white/5">
                {(paymentMethod === 'UPI' || paymentMethod === 'Card') && (
                  <div className="flex flex-col items-center justify-center py-6 text-center">
                    <div className="w-12 h-12 rounded-full bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center text-yellow-400 mb-3 animate-pulse">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-white">Online Payment Gateway (Razorpay)</p>
                    <p className="text-[10px] text-gray-400 mt-2 max-w-sm leading-relaxed">
                      Pay ₹{initialPaymentDue.toFixed(2)} securely via Cards, UPI (GPay, PhonePe, Paytm, BHIM), Netbanking, or Wallets. Any remaining balance is due after the trip is completed.
                    </p>
                  </div>
                )}

                {paymentMethod === 'Cash' && (
                  <div>
                    <p className="text-xs font-bold text-white">Cash / On-site Payment Confirmation</p>
                    <p className="text-[10px] text-gray-400 mt-1 leading-relaxed">
                      Pay ₹{initialPaymentDue.toFixed(2)} at the preferred hub during pickup. Admin must verify receipt before the booking is confirmed. Any remaining balance is due after the trip is completed.
                    </p>
                  </div>
                )}
              </div>


              <div className="flex justify-end mt-6">
                <button
                  onClick={handlePay}
                  disabled={paying}
                  className="w-full sm:w-auto px-6 py-3 bg-yellow-400 text-black font-extrabold text-xs uppercase tracking-widest rounded-xl hover:bg-yellow-300 transition-colors transform active:scale-95 cursor-pointer disabled:opacity-50 text-center justify-center flex"
                >
                  {paying ? 'Verifying payment callback...' : 'Pay & Confirm'}
                </button>
              </div>
            </div>
          )}
          {activeBooking.status === 'COMPLETED' && activeBooking.balancePayment?.status === 'PENDING' && (
            <div className="glass-panel rounded-2xl border border-yellow-400/20 bg-yellow-400/5 p-5 sm:p-6">
              <h3 className="flex items-center gap-2 font-bold text-white">
                <CreditCard className="h-4 w-4 text-yellow-400" /> Remaining trip balance
              </h3>
              <p className="mt-2 text-xs text-gray-400">
                Your trip is complete. Pay the remaining ₹{activeBooking.balancePayment.amount.toFixed(2)} securely online.
              </p>
              {balancePaymentError && balancePaymentErrorBookingId === activeBooking.id && (
                <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400">
                  {balancePaymentError}
                </p>
              )}
              <button
                type="button"
                onClick={() => handlePayBalance(activeBooking)}
                disabled={payingBalanceId !== null}
                className="mt-4 rounded-lg bg-yellow-400 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-black hover:bg-yellow-300 disabled:opacity-50"
              >
                {payingBalanceId === activeBooking.id ? 'Verifying balance payment...' : 'Pay Remaining Balance'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-10 text-center border border-white/5">
          <CheckCircle2 className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <h3 className="font-bold text-white text-base">No Active Bookings</h3>
          <p className="text-xs text-gray-500 max-w-xs mx-auto mt-2 leading-relaxed font-medium">
            You don&apos;t have any active rental bookings at the moment. Browse our catalog and book your ride today!
          </p>
          <a href="/" className="inline-block mt-6 px-6 py-2.5 bg-white text-black font-bold text-xs rounded-xl hover:bg-yellow-400">
            Search Premium Cars
          </a>
        </div>
      )}

      {/* 3. Past Rental History logs */}
      <div className="flex flex-col gap-6">
        <h2 className="font-luxury font-bold text-xl text-white tracking-wide">Past Bookings</h2>
        
        {bookingHistory.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-xs text-gray-500 border border-white/5">
            Your booking archive is empty.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {bookingHistory.map((booking) => (
              <div key={booking.id} className="glass-panel rounded-xl p-5 border border-white/5 flex flex-col justify-between gap-4">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-white text-sm">{booking.car.name}</h4>
                    <p className="text-[10px] text-gray-400 mt-1 capitalize font-semibold">
                      Lease: {new Date(booking.fromDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} – {new Date(booking.toDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                  </div>
                  <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded ${
                    booking.status === 'CLOSED' || booking.status === 'COMPLETED'
                      ? 'bg-green-500/10 text-green-500'
                      : 'bg-red-500/10 text-red-500'
                  }`}>
                    {booking.status}
                  </span>
                </div>

                <div className="flex justify-between items-center border-t border-white/5 pt-3">
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-gray-500 block">Total Amount Paid</span>
                    <span className="text-xs font-bold text-white">
                      ₹{(
                        (booking.payment?.amount || 0)
                        + (booking.balancePayment?.status === 'COMPLETED' ? booking.balancePayment.amount : 0)
                      ).toFixed(2)}
                    </span>
                  </div>
                  {booking.invoice && (
                    <button 
                      onClick={() => downloadReceiptMock(booking)}
                      className="px-3 py-1.5 bg-white/5 hover:bg-yellow-400 text-gray-300 hover:text-black font-bold text-[9px] rounded uppercase tracking-wider transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      Receipt <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {booking.balancePayment?.status === 'PENDING'
                  && (booking.status === 'COMPLETED' || booking.status === 'CLOSED') && (
                  <div className="border-t border-white/5 pt-3">
                    <p className="text-xs text-gray-300">
                      Remaining balance due: <span className="font-bold text-yellow-400">₹{booking.balancePayment.amount.toFixed(2)}</span>
                    </p>
                    {balancePaymentError && balancePaymentErrorBookingId === booking.id && (
                      <p className="mt-2 text-[10px] text-red-400">{balancePaymentError}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePayBalance(booking)}
                      disabled={payingBalanceId !== null}
                      className="mt-3 w-full rounded-lg bg-yellow-400 px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-black hover:bg-yellow-300 disabled:opacity-50"
                    >
                      {payingBalanceId === booking.id ? 'Verifying payment...' : 'Pay Remaining Balance'}
                    </button>
                  </div>
                )}
                {(booking.status === 'COMPLETED' || booking.status === 'CLOSED') && (
                  <section className="border-t border-white/5 pt-4">
                    <h5 className="text-xs font-bold text-white">Your vehicle review</h5>
                    {booking.review?.status === 'APPROVED' ? (
                      <p className="mt-2 text-xs text-green-400">Your review is approved and visible to customers.</p>
                    ) : booking.review?.status === 'PENDING' ? (
                      <p className="mt-2 text-xs text-yellow-400">Your review is waiting for admin approval.</p>
                    ) : (
                      <>
                        {booking.review?.status === 'REJECTED' && (
                          <p className="mt-2 text-xs text-gray-400">
                            This review was not approved. You can update it and submit it again.
                          </p>
                        )}
                        <div className="mt-3 flex gap-1" aria-label="Choose a rating from 1 to 5 stars">
                          {Array.from({ length: 5 }, (_, index) => {
                            const rating = index + 1;
                            const selectedRating = reviewDrafts[booking.id]?.rating
                              ?? booking.review?.rating
                              ?? 5;
                            return (
                              <button
                                key={rating}
                                type="button"
                                onClick={() => setReviewDrafts((current) => ({
                                  ...current,
                                  [booking.id]: {
                                    rating,
                                    comment: current[booking.id]?.comment ?? booking.review?.comment ?? ''
                                  }
                                }))}
                                aria-label={`${rating} star${rating === 1 ? '' : 's'}`}
                                aria-pressed={selectedRating === rating}
                                className="rounded p-1 text-yellow-400 hover:bg-white/5"
                              >
                                <Star className={`h-4 w-4 ${rating <= selectedRating ? 'fill-current' : ''}`} />
                              </button>
                            );
                          })}
                        </div>
                        <textarea
                          value={reviewDrafts[booking.id]?.comment ?? booking.review?.comment ?? ''}
                          onChange={(event) => setReviewDrafts((current) => ({
                            ...current,
                            [booking.id]: {
                              rating: current[booking.id]?.rating ?? booking.review?.rating ?? 5,
                              comment: event.target.value
                            }
                          }))}
                          minLength={10}
                          maxLength={2000}
                          rows={3}
                          placeholder="How was your rental experience? (10–2,000 characters)"
                          className="mt-2 w-full rounded-lg border border-white/10 bg-[#0A0A0A] p-3 text-xs text-white placeholder:text-gray-600 focus:border-yellow-400 focus:outline-none"
                          required
                        />
                        {reviewErrors[booking.id] && (
                          <p className="mt-2 text-xs text-red-400">{reviewErrors[booking.id]}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => submitReview(booking)}
                          disabled={reviewSubmittingId !== null
                            || (reviewDrafts[booking.id]?.comment ?? booking.review?.comment ?? '').trim().length < 10}
                          className="mt-3 rounded-lg bg-yellow-400 px-4 py-2 text-[10px] font-extrabold uppercase tracking-wider text-black hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {reviewSubmittingId === booking.id ? 'Submitting...' : 'Submit review for approval'}
                        </button>
                      </>
                    )}
                  </section>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
