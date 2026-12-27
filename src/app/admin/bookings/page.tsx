'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { isAxiosError } from 'axios';
import { bookingService } from '../../../services/api';
import { Booking, PaymentMethod } from '../../../types';
import { useAuth } from '../../../context/AuthContext';
import { getBookingInvoiceAmounts, printBookingInvoice } from '../../../utils/invoice';
import { Calendar, Users, ClipboardCheck, Award, XSquare, Clock, MapPin, Eye, FileText, CheckCircle2, XCircle, X, Trash2, Download, Printer, Loader2 } from 'lucide-react';

const formatBookingDateTime = (value: string) =>
  new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

const roundCurrency = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const getBookingPricePreview = (
  booking: Booking,
  type: 'NONE' | 'FIXED' | 'PERCENTAGE',
  value: number
) => {
  const duration = new Date(booking.toDate).getTime() - new Date(booking.fromDate).getTime();
  if (!Number.isFinite(duration) || duration <= 0) {
    return null;
  }

  const days = Math.max(1, Math.ceil(duration / (24 * 60 * 60 * 1000)));
  const subtotal = roundCurrency(booking.car.pricePerDay * days);
  if (!Number.isFinite(subtotal) || subtotal < 0 || !Number.isFinite(value) || value < 0) {
    return null;
  }

  if ((type === 'PERCENTAGE' && value > 100) || (type === 'FIXED' && value > subtotal)) {
    return null;
  }

  const rawDiscount = type === 'PERCENTAGE'
    ? subtotal * value / 100
    : type === 'FIXED'
      ? value
      : 0;
  const discount = roundCurrency(Math.min(subtotal, rawDiscount));
  const discountedSubtotal = roundCurrency(subtotal - discount);
  const originalTax = roundCurrency(subtotal * 0.05);
  const discountedTax = roundCurrency(discountedSubtotal * 0.05);

  return {
    subtotal,
    discount,
    discountedSubtotal,
    originalTotal: roundCurrency(subtotal + originalTax),
    discountedTotal: roundCurrency(discountedSubtotal + discountedTax),
  };
};

const getBookingAmountDue = (booking: Booking) => {
  const total = getBookingPricePreview(
    booking,
    booking.discountType || 'NONE',
    booking.discountValue || 0
  )?.discountedTotal ?? 0;
  const initialDue = booking.status === 'APPROVED_PENDING_PAYMENT'
    ? booking.payment?.status === 'COMPLETED'
      ? 0
      : booking.payment?.amount ?? booking.advanceAmount ?? total
    : booking.payment?.status === 'PENDING'
      ? booking.payment.amount
      : 0;
  const balanceDue = booking.balancePayment && booking.balancePayment.status !== 'COMPLETED'
    ? booking.balancePayment.amount
    : 0;
  const extensionDue = (booking.extensions || [])
    .filter((extension) => extension.paymentStatus === 'DUE')
    .reduce((amount, extension) => amount + extension.totalAmount, 0);

  return roundCurrency(initialDue + balanceDue + extensionDue);
};

const getBookingAmountCollected = (booking: Booking) => {
  const initialPayment = booking.payment?.status === 'COMPLETED' ? booking.payment.amount : 0;
  const balancePayment = booking.balancePayment?.status === 'COMPLETED'
    ? booking.balancePayment.amount
    : 0;
  const extensionPayments = (booking.extensions || [])
    .filter((extension) => extension.paymentStatus === 'PAID')
    .reduce((amount, extension) => amount + extension.totalAmount, 0);

  return roundCurrency(initialPayment + balancePayment + extensionPayments);
};

const formatCurrency = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
}).format(amount);

export default function AdminBookingsPage() {
  const { admin, loading: authLoading } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [loadingBookingId, setLoadingBookingId] = useState<string | null>(null);
  const bookingDetailsRequest = useRef(0);
  const bookingListRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Filters state
  const [dateFilter, setDateFilter] = useState<'All' | 'Today' | 'This Week' | 'This Month' | 'Custom'>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  
  const [processing, setProcessing] = useState(false);
  const [manualPaymentMethod, setManualPaymentMethod] = useState<PaymentMethod>('Cash');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [discountType, setDiscountType] = useState<'NONE' | 'FIXED' | 'PERCENTAGE'>('NONE');
  const [discountValue, setDiscountValue] = useState('0');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [balancePaymentMethod, setBalancePaymentMethod] = useState<PaymentMethod>('Cash');
  const [extensionDays, setExtensionDays] = useState('1');
  const [extensionPaymentMethod, setExtensionPaymentMethod] = useState<PaymentMethod>('Cash');
  const [invoiceMonth, setInvoiceMonth] = useState(() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
  const [exportingInvoices, setExportingInvoices] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);

  const openDocumentPreview = (url: string, title: string) => {
    setPreviewUrl(url);
    setPreviewTitle(title);
  };

  const fetchBookings = useCallback(async () => {
    const requestId = ++bookingListRequest.current;
    if (dateFilter === 'Custom' && (!startDate || !endDate || startDate > endDate)) {
      await Promise.resolve();
      if (requestId === bookingListRequest.current) {
        setBookings([]);
        setLoading(false);
      }
      return;
    }

    try {
      const params = {
        ...(dateFilter !== 'All' && { dateFilter }),
        ...(dateFilter === 'Custom' && startDate && endDate && { startDate, endDate })
      };
      const list = await bookingService.adminList(params);
      if (requestId === bookingListRequest.current) {
        setBookings(list);
      }
    } catch (err) {
      if (requestId === bookingListRequest.current) {
        console.error('Failed to load bookings list', err);
      }
    } finally {
      if (requestId === bookingListRequest.current) {
        setLoading(false);
      }
    }
  }, [dateFilter, startDate, endDate]);

  useEffect(() => {
    if (!authLoading && admin) {
      void Promise.resolve().then(fetchBookings);
    }
  }, [fetchBookings, authLoading, admin]);

  const paymentDueBookings = bookings.filter((booking) => getBookingAmountDue(booking) > 0);
  const activeBookingCount = bookings.filter((booking) => booking.status === 'ACTIVE').length;
  const pendingApprovalCount = bookings.filter(
    (booking) => booking.status === 'PENDING_ADMIN_APPROVAL'
  ).length;
  const awaitingPaymentCount = bookings.filter(
    (booking) => booking.status === 'APPROVED_PENDING_PAYMENT'
  ).length;
  const paymentsDue = roundCurrency(
    paymentDueBookings.reduce((amount, booking) => amount + getBookingAmountDue(booking), 0)
  );
  const paymentsCollected = roundCurrency(
    bookings.reduce((amount, booking) => amount + getBookingAmountCollected(booking), 0)
  );
  const visibleBookings = bookings.filter((booking) => {
    const matchesStatus = statusFilter === 'All'
      || (statusFilter === 'PAYMENT_DUE'
        ? getBookingAmountDue(booking) > 0
        : booking.status === statusFilter);
    if (!matchesStatus) {
      return false;
    }

    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return true;
    }

    return [
      booking.id,
      booking.user?.name,
      booking.user?.email,
      booking.user?.phone,
      booking.car?.name,
      booking.destination,
      booking.status
    ].some((value) => value?.toLowerCase().includes(query));
  });

  const handleRowClick = async (booking: Booking) => {
    const requestId = ++bookingDetailsRequest.current;
    setLoadingBookingId(booking.id);
    setSelectedBooking(null);
    try {
      const details = await bookingService.getDetails(booking.id);
      if (requestId !== bookingDetailsRequest.current) return;
      setSelectedBooking(details);
      setDiscountType(details.discountType || 'NONE');
      setDiscountValue(String(details.discountValue || 0));
      setAdvanceAmount(details.advanceAmount == null ? '' : String(details.advanceAmount));
    } catch (err) {
      if (requestId === bookingDetailsRequest.current) {
        alert('Failed to query booking detailed information.');
      }
    } finally {
      if (requestId === bookingDetailsRequest.current) {
        setLoadingBookingId(null);
      }
    }
  };

  const handleSaveDiscount = async () => {
    if (!selectedBooking) return;
    setProcessing(true);
    try {
      await bookingService.adminSetDiscount(selectedBooking.id, {
        discountType,
        discountValue: discountType === 'NONE' ? 0 : Number(discountValue)
      });
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      setDiscountValue(String(refreshed.discountValue || 0));
      await fetchBookings();
      alert('Discount saved. It will be applied to the customer’s payment.');
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to save booking discount.');
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveAdvance = async () => {
    if (!selectedBooking || processing) return;
    const rawAmount = advanceAmount.trim();
    const amount = rawAmount === '' ? null : Number(rawAmount);
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
      alert('Enter a positive advance amount, or leave it blank to require full payment.');
      return;
    }

    setProcessing(true);
    try {
      const result = await bookingService.adminSetAdvance(selectedBooking.id, amount);
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      setAdvanceAmount(refreshed.advanceAmount == null ? '' : String(refreshed.advanceAmount));
      await fetchBookings();
      alert(result.message);
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to save the advance amount.');
    } finally {
      setProcessing(false);
    }
  };

  const handleMarkBalancePaymentReceived = async () => {
    if (!selectedBooking || processing) return;
    setProcessing(true);
    try {
      const result = await bookingService.adminMarkBalancePaymentReceived(
        selectedBooking.id,
        balancePaymentMethod
      );
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      await fetchBookings();
      alert(result.message);
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to record the remaining balance.');
    } finally {
      setProcessing(false);
    }
  };

  const handleExportInvoices = async () => {
    setExportingInvoices(true);
    try {
      const csv = await bookingService.adminExportInvoices(invoiceMonth);
      const downloadUrl = URL.createObjectURL(csv);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `fitbros-invoices-${invoiceMonth}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to export monthly invoices.');
    } finally {
      setExportingInvoices(false);
    }
  };

  const handlePrintInvoice = () => {
    if (!selectedBooking?.invoice) return;
    if (!printBookingInvoice(selectedBooking)) {
      alert('Please allow pop-ups to print or save the invoice.');
    }
  };

  // Operations
  const handleApprove = async () => {
    if (!selectedBooking) return;
    setProcessing(true);
    try {
      await bookingService.adminApprove(selectedBooking.id);
      alert('KYC documents approved. User notified to pay.');
      // Refresh details
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      fetchBookings();
    } catch (err) {
      alert('Verification approval failed.');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!selectedBooking) return;
    setProcessing(true);
    try {
      await bookingService.adminReject(selectedBooking.id);
      alert('KYC request rejected.');
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      fetchBookings();
    } catch (err) {
      alert('Verification rejection failed.');
    } finally {
      setProcessing(false);
    }
  };

  const handleReopenExpired = async () => {
    if (!selectedBooking || processing) return;
    if (!window.confirm('Reopen this future trip? It will be checked against other reservations and returned to the appropriate admin/payment stage.')) {
      return;
    }

    setProcessing(true);
    try {
      const result = await bookingService.adminReopen(selectedBooking.id);
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      await fetchBookings();
      alert(result.message);
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to reopen this booking.');
    } finally {
      setProcessing(false);
    }
  };

  const handleMarkPaymentReceived = async () => {
    if (!selectedBooking || processing) return;
    setProcessing(true);
    try {
      await bookingService.adminMarkPaymentReceived(selectedBooking.id, manualPaymentMethod);
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      await fetchBookings();
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err)
        ? err.response?.data?.message
        : undefined;
      alert(message || 'Failed to record payment.');
    } finally {
      setProcessing(false);
    }
  };

  const handleStartTrip = async () => {
    if (!selectedBooking) return;
    setProcessing(true);
    try {
      await bookingService.adminStartTrip(selectedBooking.id);
      alert('Trip set to ACTIVE.');
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      fetchBookings();
    } catch (err) {
      alert('Failed to register active trip.');
    } finally {
      setProcessing(false);
    }
  };

  const handleEndTrip = async () => {
    if (!selectedBooking) return;
    setProcessing(true);
    try {
      await bookingService.adminEndTrip(selectedBooking.id);
      alert('Trip marked as COMPLETED.');
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      fetchBookings();
    } catch (err) {
      alert('Failed to log trip completion.');
    } finally {
      setProcessing(false);
    }
  };

  const handleExtendTrip = async () => {
    if (!selectedBooking || processing) return;
    const days = Number(extensionDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      alert('Enter a whole number of extension days between 1 and 365.');
      return;
    }

    setProcessing(true);
    try {
      const result = await bookingService.adminExtendTrip(selectedBooking.id, days);
      setSelectedBooking((current) => current
        ? { ...current, ...result.booking }
        : result.booking);
      setBookings((current) => current.map((booking) =>
        booking.id === result.booking.id
          ? { ...booking, toDate: result.booking.toDate }
          : booking
      ));
      setExtensionDays('1');
      alert(result.message);
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to extend the trip.');
    } finally {
      setProcessing(false);
    }
  };

  const handleMarkExtensionPaid = async (extensionId: string) => {
    if (!selectedBooking || processing) return;
    setProcessing(true);
    try {
      await bookingService.adminMarkTripExtensionPaid(
        selectedBooking.id,
        extensionId,
        extensionPaymentMethod
      );
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      alert('Extension charge marked as collected.');
    } catch (err: unknown) {
      const message = isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
      alert(message || 'Failed to update extension payment status.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCloseBooking = async () => {
    if (!selectedBooking) return;
    setProcessing(true);
    try {
      await bookingService.adminClose(selectedBooking.id);
      alert('Booking finalized and archived.');
      const refreshed = await bookingService.getDetails(selectedBooking.id);
      setSelectedBooking(refreshed);
      fetchBookings();
    } catch (err) {
      alert('Failed to close booking.');
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteBooking = async () => {
    if (!selectedBooking || processing) return;
    const bookingToDelete = selectedBooking;
    if (!window.confirm(`Permanently delete booking #${bookingToDelete.id.substring(18)} and its associated documents and payment records?`)) {
      return;
    }

    setProcessing(true);
    try {
      await bookingService.adminDelete(bookingToDelete.id);
      setBookings((current) => current.filter((booking) => booking.id !== bookingToDelete.id));
      setSelectedBooking(null);
    } catch (err) {
      alert('Failed to delete booking.');
    } finally {
      setProcessing(false);
    }
  };

  const getStatusStyle = (status: Booking['status']) => {
    switch (status) {
      case 'PENDING_ADMIN_APPROVAL': return 'bg-yellow-400/10 text-yellow-400 border-yellow-400/20';
      case 'REJECTED': return 'bg-red-500/10 text-red-500 border-red-500/20';
      case 'EXPIRED': return 'bg-neutral-800 text-gray-500 border-neutral-700';
      case 'APPROVED_PENDING_PAYMENT': return 'bg-blue-400/10 text-blue-400 border-blue-400/20';
      case 'CONFIRMED': return 'bg-green-500/10 text-green-500 border-green-500/20';
      case 'ACTIVE': return 'bg-orange-500/10 text-orange-500 border-orange-500/20';
      case 'COMPLETED': return 'bg-purple-500/10 text-purple-500 border-purple-500/20';
      case 'CLOSED': return 'bg-neutral-800 text-gray-400 border-neutral-700';
    }
  };

  const isReadOnly = selectedBooking?.status === 'CLOSED' || selectedBooking?.status === 'REJECTED' || selectedBooking?.status === 'EXPIRED';
  const bookingPrice = selectedBooking
    ? getBookingPricePreview(
        selectedBooking,
        selectedBooking.discountType || 'NONE',
        selectedBooking.discountValue || 0
      )
    : null;

  if (authLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#0A0A0A] text-white">
        <span>Loading bookings management console...</span>
      </div>
    );
  }

  if (!admin) {
    return null;
  }

  return (
    <div className="flex-1 bg-[#0A0A0A] py-8 sm:py-12 px-4 sm:px-6 md:px-12 max-w-7xl mx-auto w-full flex flex-col gap-6 sm:gap-8">
      
      {/* Page Title */}
      <div>
        <h2 className="font-luxury font-bold text-xl text-white tracking-wide">Bookings Management</h2>
        <p className="text-xs text-gray-400 mt-1 font-medium">Verify driver documents, log cash receipt, and monitor trips</p>
      </div>

      {/* Filter widgets */}
      <div className="glass-panel rounded-2xl p-5 border border-white/5 flex flex-wrap gap-6 items-center justify-between">
        
        {/* Status Filters (Tabs) */}
        <div className="flex flex-wrap gap-2">
          {['All', 'PENDING_ADMIN_APPROVAL', 'APPROVED_PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'REJECTED', 'EXPIRED', 'CLOSED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                statusFilter === st 
                  ? 'border-yellow-400 bg-yellow-400/10 text-yellow-400' 
                  : 'border-white/5 bg-[#171717]/30 text-gray-400 hover:text-white'
              }`}
            >
              {st === 'All' ? 'All Statuses' : st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        {/* Date Filters */}
        <div className="flex items-center gap-3">
          <select
            value={dateFilter}
            onChange={(e) => {
              setLoading(true);
              setDateFilter(e.target.value as typeof dateFilter);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#171717] border border-white/5 text-xs text-white focus:outline-none focus:border-yellow-400 font-semibold cursor-pointer"
          >
            <option value="All">All Dates</option>
            <option value="Today">Today</option>
            <option value="This Week">This Week</option>
            <option value="This Month">This Month</option>
            <option value="Custom">Custom Range</option>
          </select>

          {dateFilter === 'Custom' && (
            <div className="flex items-center gap-2 animate-in fade-in slide-in-from-right duration-200">
              <input 
                type="date"
                value={startDate}
                onChange={(e) => {
                  setLoading(true);
                  setStartDate(e.target.value);
                }}
                className="px-2 py-1 bg-[#171717] border border-white/5 rounded text-xs text-white" 
              />
              <span className="text-[10px] text-gray-500">to</span>
              <input 
                type="date"
                value={endDate}
                onChange={(e) => {
                  setLoading(true);
                  setEndDate(e.target.value);
                }}
                className="px-2 py-1 bg-[#171717] border border-white/5 rounded text-xs text-white" 
              />
            </div>
          )}
        </div>

      </div>

      <section aria-label="Booking overview" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Booking overview</h3>
            <p className="mt-1 text-[10px] text-gray-500">
              Counts and payment totals use the selected pickup-date period.
            </p>
          </div>
          {dateFilter === 'Custom' && startDate && endDate && startDate > endDate && (
            <p className="text-[10px] font-semibold text-red-400" role="alert">
              The start date must be on or before the end date.
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <button
            type="button"
            onClick={() => setStatusFilter('ACTIVE')}
            className={`rounded-xl border p-4 text-left transition-colors ${
              statusFilter === 'ACTIVE'
                ? 'border-orange-400/40 bg-orange-400/10'
                : 'border-white/5 bg-[#171717]/50 hover:border-orange-400/30'
            }`}
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Active bookings</span>
            <span className="mt-2 block text-2xl font-extrabold text-orange-300">{activeBookingCount}</span>
            <span className="mt-1 block text-[9px] text-gray-500">View active trips</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('PENDING_ADMIN_APPROVAL')}
            className={`rounded-xl border p-4 text-left transition-colors ${
              statusFilter === 'PENDING_ADMIN_APPROVAL'
                ? 'border-yellow-400/40 bg-yellow-400/10'
                : 'border-white/5 bg-[#171717]/50 hover:border-yellow-400/30'
            }`}
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Pending approval</span>
            <span className="mt-2 block text-2xl font-extrabold text-yellow-300">{pendingApprovalCount}</span>
            <span className="mt-1 block text-[9px] text-gray-500">Needs admin review</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('APPROVED_PENDING_PAYMENT')}
            className={`rounded-xl border p-4 text-left transition-colors ${
              statusFilter === 'APPROVED_PENDING_PAYMENT'
                ? 'border-blue-400/40 bg-blue-400/10'
                : 'border-white/5 bg-[#171717]/50 hover:border-blue-400/30'
            }`}
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Awaiting payment</span>
            <span className="mt-2 block text-2xl font-extrabold text-blue-300">{awaitingPaymentCount}</span>
            <span className="mt-1 block text-[9px] text-gray-500">Approved bookings</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('PAYMENT_DUE')}
            className={`rounded-xl border p-4 text-left transition-colors ${
              statusFilter === 'PAYMENT_DUE'
                ? 'border-red-400/40 bg-red-400/10'
                : 'border-white/5 bg-[#171717]/50 hover:border-red-400/30'
            }`}
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Payments due</span>
            <span className="mt-2 block text-xl font-extrabold text-red-300">{formatCurrency(paymentsDue)}</span>
            <span className="mt-1 block text-[9px] text-gray-500">{paymentDueBookings.length} booking(s) with balance</span>
          </button>
          <div className="rounded-xl border border-white/5 bg-[#171717]/50 p-4">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Payments collected</span>
            <span className="mt-2 block text-xl font-extrabold text-green-300">{formatCurrency(paymentsCollected)}</span>
            <span className="mt-1 block text-[9px] text-gray-500">Recorded payments</span>
          </div>
        </div>
      </section>

      <div className="glass-panel rounded-2xl p-4 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold text-white">Monthly invoice export</h3>
          <p className="text-[10px] text-gray-500 mt-1">Download paid invoices issued in the selected month as a CSV for your auditor.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={invoiceMonth}
            onChange={(event) => setInvoiceMonth(event.target.value)}
            className="rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white"
          />
          <button
            type="button"
            onClick={handleExportInvoices}
            disabled={exportingInvoices || !invoiceMonth}
            className="inline-flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2 text-[10px] font-extrabold uppercase tracking-wider text-black hover:bg-yellow-300 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingInvoices ? 'Preparing...' : 'Download CSV'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
        
        {/* Bookings Table Column */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          <div className="relative">
            <label htmlFor="booking-search" className="sr-only">Search bookings</label>
            <input
              id="booking-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search customer, email, car, destination, booking ID..."
              className="w-full rounded-xl border border-white/10 bg-[#171717]/70 px-4 py-3 text-xs text-white placeholder:text-gray-500 focus:border-yellow-400 focus:outline-none"
            />
            <p className="mt-1 px-1 text-[9px] text-gray-500">
              Showing {visibleBookings.length} of {bookings.length} bookings
            </p>
          </div>
          
          {/* Mobile view cards */}
          <div className="lg:hidden flex flex-col gap-4">
            {loading ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-xs text-gray-500 border border-white/5">
                Loading bookings catalog...
              </div>
            ) : visibleBookings.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-xs text-gray-500 border border-white/5">
                No booking requests matched criteria.
              </div>
            ) : (
              visibleBookings.map((b) => (
                <div
                  key={b.id}
                  onClick={() => handleRowClick(b)}
                  aria-busy={loadingBookingId === b.id}
                  className={`glass-panel rounded-2xl p-5 border transition-all cursor-pointer flex flex-col gap-3.5 relative overflow-hidden ${
                    selectedBooking?.id === b.id 
                      ? 'border-yellow-400/50 bg-[#171717]/80 shadow-md shadow-yellow-400/5' 
                      : 'border-white/5 hover:border-white/10 bg-[#171717]/30'
                  }`}
                >
                  <div className="flex justify-between items-center border-b border-white/5 pb-2.5">
                    <span className="font-luxury font-bold text-white text-xs">#{b.id.substring(18)}</span>
                    <div className="flex items-center gap-2">
                      {loadingBookingId === b.id && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-yellow-400" role="status">
                          <Loader2 className="h-3 w-3 animate-spin" /> Loading
                        </span>
                      )}
                      <span className={`text-[8px] uppercase font-extrabold border px-2 py-0.5 rounded-full ${getStatusStyle(b.status)}`}>
                        {b.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-[11px] font-semibold text-gray-400">
                    <div>
                      <span className="text-[8px] uppercase text-gray-500 block mb-0.5">Customer</span>
                      <span className="text-white font-bold">{b.user?.name}</span>
                    </div>
                    <div>
                      <span className="text-[8px] uppercase text-gray-500 block mb-0.5">Car Model</span>
                      <span className="text-white font-bold">{b.car?.name}</span>
                    </div>
                    <div>
                      <span className="text-[8px] uppercase text-gray-500 block mb-0.5">Pickup</span>
                      <span className="text-white font-medium">{formatBookingDateTime(b.fromDate)}</span>
                    </div>
                    <div>
                      <span className="text-[8px] uppercase text-gray-500 block mb-0.5">Return</span>
                      <span className="text-white font-medium">{formatBookingDateTime(b.toDate)}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop view table */}
          <div className="hidden lg:block glass-panel rounded-2xl border border-white/5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="hidden lg:table w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/5 border-b border-white/5 text-[9px] uppercase tracking-wider text-gray-400 font-bold">
                    <th className="p-4">Booking ID</th>
                    <th className="p-4">Customer</th>
                    <th className="p-4">Car Model</th>
                    <th className="p-4">Pickup Date</th>
                    <th className="p-4">Return Date</th>
                    <th className="p-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs text-gray-300">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-gray-500">Loading bookings catalog...</td>
                    </tr>
                  ) : visibleBookings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-gray-500">No booking request matched criteria.</td>
                    </tr>
                  ) : (
                    visibleBookings.map((b) => (
                      <tr 
                        key={b.id} 
                        onClick={() => handleRowClick(b)}
                        aria-busy={loadingBookingId === b.id}
                        className={`hover:bg-white/5 cursor-pointer transition-colors ${
                          selectedBooking?.id === b.id ? 'bg-white/5 border-l-2 border-yellow-400' : ''
                        }`}
                      >
                        <td className="p-4 font-bold text-white">
                          <span className="inline-flex items-center gap-2">
                            #{b.id.substring(18)}
                            {loadingBookingId === b.id && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-yellow-400" role="status">
                                <Loader2 className="h-3 w-3 animate-spin" /> Loading
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="p-4 font-semibold">{b.user?.name}</td>
                        <td className="p-4">{b.car?.name}</td>
                        <td className="p-4 font-medium">{formatBookingDateTime(b.fromDate)}</td>
                        <td className="p-4 font-medium">{formatBookingDateTime(b.toDate)}</td>
                        <td className="p-4">
                          <span className={`text-[9px] uppercase font-bold border px-2 py-0.5 rounded-full ${getStatusStyle(b.status)}`}>
                            {b.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Selected Booking Details Sidepanel Drawer */}
        <div className="flex flex-col gap-6">
          {loadingBookingId ? (
            <div className="glass-panel rounded-2xl p-10 border border-white/5 flex flex-col items-center justify-center gap-3 text-center min-h-48" role="status">
              <Loader2 className="h-6 w-6 animate-spin text-yellow-400" />
              <span className="text-xs font-semibold text-gray-300">Loading booking details...</span>
            </div>
          ) : selectedBooking ? (
            <div className="glass-panel rounded-2xl p-6 border border-white/5 flex flex-col gap-6 animate-in fade-in zoom-in-95 duration-200">
              
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-luxury font-bold text-white text-base">Booking Ref Details</h3>
                <span className={`text-[9px] font-extrabold px-2 py-0.5 border rounded-full ${getStatusStyle(selectedBooking.status)}`}>
                  {selectedBooking.status}
                </span>
              </div>

              {/* Customer Info */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold flex items-center gap-1">
                  <Users className="w-3 h-3 text-yellow-400" /> Customer Information
                </span>
                <p className="text-xs font-bold text-white mt-1">{selectedBooking.user?.name}</p>
                <p className="text-[10px] text-gray-400 font-semibold">{selectedBooking.user?.email}</p>
                <p className="text-[10px] text-gray-400 font-semibold">{selectedBooking.user?.phone || 'No phone logged'}</p>
              </div>

              {/* Trip Logs */}
              <div className="flex flex-col gap-2 border-t border-white/5 pt-4">
                <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-yellow-400" /> Rental Logistics
                </span>
                <div className="grid grid-cols-2 gap-3 text-[10px] font-semibold text-gray-400 mt-1">
                  <div>
                    <span className="block text-[8px] uppercase text-gray-500">Pickup</span>
                    <span className="text-white mt-0.5 block">{formatBookingDateTime(selectedBooking.fromDate)}</span>
                  </div>
                  <div>
                    <span className="block text-[8px] uppercase text-gray-500">Return</span>
                    <span className="text-white mt-0.5 block">{formatBookingDateTime(selectedBooking.toDate)}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="block text-[8px] uppercase text-gray-500">Pickup Lounge Hub</span>
                    <span className="text-white mt-0.5 block flex items-center gap-1"><MapPin className="w-3 h-3 text-yellow-400" /> {selectedBooking.pickupLocation}</span>
                  </div>
                  <div>
                    <span className="block text-[8px] uppercase text-gray-500">Destination</span>
                    <span className="text-white mt-0.5 block">{selectedBooking.destination}</span>
                  </div>
                  <div>
                    <span className="block text-[8px] uppercase text-gray-500">Purpose</span>
                    <span className="text-white mt-0.5 block">{selectedBooking.purpose}</span>
                  </div>
                </div>
              </div>

              {/* KYC Document preview cards */}
              {selectedBooking.documents && (
                <div className="flex flex-col gap-2 border-t border-white/5 pt-4">
                  <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold flex items-center gap-1">
                    <Eye className="w-3 h-3 text-yellow-400" /> Identity Documents Previews
                  </span>
                  
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {/* License image popup simulation */}
                    <div className="p-2 bg-[#0A0A0A] border border-white/5 rounded-lg text-[9px] flex flex-col justify-between items-center text-center">
                      <span className="text-gray-400 font-bold">Driving License</span>
                      <button 
                        type="button"
                        onClick={() => {
                          openDocumentPreview(selectedBooking.documents!.license, 'Driving License');
                        }}
                        className="mt-2 text-yellow-400 font-bold hover:text-yellow-300 flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" /> Preview Document
                      </button>
                    </div>

                    <div className="p-2 bg-[#0A0A0A] border border-white/5 rounded-lg text-[9px] flex flex-col justify-between items-center text-center">
                      <span className="text-gray-400 font-bold">Aadhaar Card</span>
                      <button 
                        type="button"
                        onClick={() => {
                          openDocumentPreview(selectedBooking.documents!.aadhaar, 'Aadhaar Card');
                        }}
                        className="mt-2 text-yellow-400 font-bold hover:text-yellow-300 flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" /> Preview Document
                      </button>
                    </div>

                    <div className="p-2 bg-[#0A0A0A] border border-white/5 rounded-lg text-[9px] flex flex-col justify-between items-center text-center">
                      <span className="text-gray-400 font-bold">PAN Card</span>
                      <button 
                        type="button"
                        onClick={() => {
                          openDocumentPreview(selectedBooking.documents!.pan, 'PAN Card');
                        }}
                        className="mt-2 text-yellow-400 font-bold hover:text-yellow-300 flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" /> Preview Document
                      </button>
                    </div>

                    <div className="p-2 bg-[#0A0A0A] border border-white/5 rounded-lg text-[9px] flex flex-col justify-between items-center text-center">
                      <span className="text-gray-400 font-bold">Verification Selfie</span>
                      <button 
                        type="button"
                        onClick={() => {
                          openDocumentPreview(selectedBooking.documents!.selfie, 'Verification Selfie');
                        }}
                        className="mt-2 text-yellow-400 font-bold hover:text-yellow-300 flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" /> Preview Document
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Agreement electronic signature render */}
              {selectedBooking.agreement && (
                <div className="flex flex-col gap-2 border-t border-white/5 pt-4">
                  <div className="flex justify-between items-center">
                    <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Agreement E-Signature</span>
                    {selectedBooking.agreement.pdfUrl && (
                      <a 
                        href={selectedBooking.agreement.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[9px] font-bold text-yellow-400 hover:text-yellow-300 flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" /> View Agreement PDF
                      </a>
                    )}
                  </div>
                  <div className="p-2 bg-white border border-white/5 rounded-lg flex items-center justify-center h-20">
                    <img 
                      src={selectedBooking.agreement.signature} 
                      alt="Customer drawn signature"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                </div>
              )}

              {/* Billing & Payment details */}
              <div className="flex flex-col gap-2 border-t border-white/5 pt-4">
                  <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold flex items-center gap-1">
                    <FileText className="w-3 h-3 text-yellow-400" /> Billing & Payment Details
                  </span>
                  <div className="p-4 bg-[#0A0A0A] border border-white/5 rounded-lg text-xs font-semibold text-gray-400 flex flex-col gap-2">
                    <div className="flex justify-between">
                      <span className="text-gray-500 text-[10px]">Booking total</span>
                      <span className="text-white text-[11px] font-bold">
                        {bookingPrice ? `INR ${bookingPrice.discountedTotal.toFixed(2)}` : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500 text-[10px]">Payment Status</span>
                      <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                        selectedBooking.payment?.status === 'COMPLETED'
                          ? 'bg-green-500/10 text-green-500 border border-green-500/20'
                          : selectedBooking.payment
                            ? 'bg-yellow-400/10 text-yellow-400 border border-yellow-400/20'
                            : 'bg-white/5 text-gray-400 border border-white/10'
                      }`}>
                        {selectedBooking.payment?.status || 'NOT RECORDED'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500 text-[10px]">Method</span>
                      <span className="text-white text-[10px]">{selectedBooking.payment?.method || 'Not recorded'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500 text-[10px]">
                        {selectedBooking.payment ? 'Initial payment' : 'Expected initial payment'}
                      </span>
                      <span className="text-yellow-400 text-[11px] font-bold">
                        {selectedBooking.payment
                          ? `INR ${selectedBooking.payment.amount.toFixed(2)}`
                          : bookingPrice
                            ? `INR ${(selectedBooking.advanceAmount ?? bookingPrice.discountedTotal).toFixed(2)}`
                            : 'Unavailable'}
                      </span>
                    </div>
                    {!selectedBooking.payment && (
                      <p className="text-[9px] text-gray-500">
                        No payment has been recorded for this booking yet.
                      </p>
                    )}
                    {selectedBooking.balancePayment && (
                      <div className="flex flex-col gap-2 border-t border-white/5 pt-2">
                        <div className="flex justify-between">
                          <span className="text-gray-500 text-[10px]">Remaining balance</span>
                          <span className="text-white text-[10px] font-bold">
                            ₹{selectedBooking.balancePayment.amount.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500 text-[10px]">Balance status</span>
                          <span className={selectedBooking.balancePayment.status === 'COMPLETED' ? 'text-green-400 text-[10px] font-bold' : 'text-yellow-400 text-[10px] font-bold'}>
                            {selectedBooking.balancePayment.status}
                            {selectedBooking.balancePayment.method ? ` · ${selectedBooking.balancePayment.method}` : ''}
                          </span>
                        </div>
                        {selectedBooking.balancePayment.status === 'PENDING'
                          && (selectedBooking.status === 'COMPLETED' || selectedBooking.status === 'CLOSED') && (
                            <>
                              <label htmlFor="balance-payment-method" className="text-[9px] uppercase tracking-widest text-gray-400 font-bold">
                                Record balance collected via
                              </label>
                              <select
                                id="balance-payment-method"
                                value={balancePaymentMethod}
                                onChange={(event) => setBalancePaymentMethod(event.target.value as PaymentMethod)}
                                disabled={processing}
                                className="w-full rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white"
                              >
                                <option value="Cash">Cash</option>
                                <option value="UPI">UPI</option>
                                <option value="Card">Card</option>
                                <option value="NetBanking">Net Banking</option>
                                <option value="Wallet">Wallet</option>
                                <option value="Other">Other</option>
                              </select>
                              <button
                                type="button"
                                onClick={handleMarkBalancePaymentReceived}
                                disabled={processing}
                                className="w-full rounded-lg bg-green-500/10 py-2 text-[10px] font-bold text-green-400 hover:bg-green-500/20 disabled:opacity-50"
                              >
                                {processing ? 'Recording...' : 'Mark Balance Collected'}
                              </button>
                            </>
                          )}
                      </div>
                    )}
                    {selectedBooking.invoice && (
                      <div className="flex flex-col gap-2 border-t border-white/5 pt-2 mt-1">
                        <div className="flex justify-between">
                          <span className="text-gray-500 text-[10px]">Invoice Number</span>
                          <span className="text-white text-[10px] font-mono">#{selectedBooking.invoice.invoiceNumber}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowInvoice(true)}
                          className="w-full rounded-lg border border-yellow-400/20 bg-yellow-400/5 py-2 text-[10px] font-bold text-yellow-400 hover:bg-yellow-400/10"
                        >
                          View Invoice
                        </button>
                      </div>
                    )}
                  </div>
              </div>

              {selectedBooking.status === 'PENDING_ADMIN_APPROVAL' && !selectedBooking.payment && (
                <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
                  {(() => {
                    const preview = getBookingPricePreview(
                      selectedBooking,
                      discountType,
                      Number(discountValue)
                    );

                    return (
                      <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-3" aria-live="polite">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-gray-500">
                          Price comparison
                        </p>
                        {preview ? (
                          <div className="mt-2 flex flex-col gap-2 text-[11px]">
                            <div className="flex justify-between text-gray-400">
                              <span>Original rental price</span>
                              <span>₹{preview.subtotal.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-green-400">
                              <span>Discount</span>
                              <span>-₹{preview.discount.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between border-t border-white/10 pt-2 font-bold text-white">
                              <span>Rental price after discount</span>
                              <span>₹{preview.discountedSubtotal.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-gray-500">
                              <span>Total before discount (incl. 5% tax)</span>
                              <span>₹{preview.originalTotal.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between font-extrabold text-yellow-400">
                              <span>Total after discount (incl. 5% tax)</span>
                              <span>₹{preview.discountedTotal.toFixed(2)}</span>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-2 text-[10px] text-red-400">
                            Enter a valid discount no greater than the rental price to preview the updated total.
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  <div>
                    <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Customer Discount</span>
                    <p className="mt-1 text-[10px] text-gray-500">Set a discount before approving the booking. Tax is calculated after discount.</p>
                  </div>
                  <select
                    value={discountType}
                    onChange={(event) => {
                      const value = event.target.value as 'NONE' | 'FIXED' | 'PERCENTAGE';
                      setDiscountType(value);
                      if (value === 'NONE') setDiscountValue('0');
                    }}
                    disabled={processing}
                    className="w-full rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white"
                  >
                    <option value="NONE">No discount</option>
                    <option value="FIXED">Fixed amount (INR)</option>
                    <option value="PERCENTAGE">Percentage</option>
                  </select>
                  {discountType !== 'NONE' && (
                    <input
                      type="number"
                      min={0}
                      max={discountType === 'PERCENTAGE' ? 100 : undefined}
                      step="0.01"
                      value={discountValue}
                      onChange={(event) => setDiscountValue(event.target.value)}
                      disabled={processing}
                      aria-label={discountType === 'PERCENTAGE' ? 'Discount percentage' : 'Fixed discount in INR'}
                      placeholder={discountType === 'PERCENTAGE' ? 'Discount percent' : 'Discount in INR'}
                      className="w-full rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white"
                    />
                  )}
                  {selectedBooking.discountAmount ? (
                    <p className="text-[10px] text-green-400">Current discount: ₹{selectedBooking.discountAmount.toFixed(2)}</p>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleSaveDiscount}
                    disabled={processing || (discountType !== 'NONE' && (!discountValue || Number(discountValue) <= 0))}
                    className="w-full rounded-lg border border-yellow-400/20 bg-yellow-400/5 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-yellow-400 hover:bg-yellow-400/10 disabled:opacity-50"
                  >
                    {processing ? 'Saving...' : 'Save Discount'}
                  </button>
                  {(() => {
                    const savedPrice = getBookingPricePreview(
                      selectedBooking,
                      selectedBooking.discountType || 'NONE',
                      selectedBooking.discountValue || 0
                    );
                    const amount = advanceAmount.trim() === '' ? null : Number(advanceAmount);
                    const remaining = savedPrice && amount !== null
                      ? roundCurrency(savedPrice.discountedTotal - amount)
                      : 0;
                    const advanceIsValid = savedPrice !== null && (
                      amount === null
                      || (
                        Number.isFinite(amount)
                        && amount > 0
                        && amount <= savedPrice.discountedTotal
                        && (remaining === 0 || remaining >= 1)
                        && Math.abs(amount - roundCurrency(amount)) < 0.000001
                      )
                    );

                    return (
                      <div className="flex flex-col gap-2 border-t border-white/5 pt-4">
                        <div>
                          <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Advance payment</span>
                          <p className="mt-1 text-[10px] text-gray-500">
                            Set a fixed INR amount due before the trip. The remaining balance is payable after trip completion. Leave blank for full payment before pickup.
                          </p>
                        </div>
                        <label htmlFor="booking-advance-amount" className="text-[10px] font-semibold text-gray-400">
                          Advance (INR)
                        </label>
                        <input
                          id="booking-advance-amount"
                          type="number"
                          min={1}
                          max={savedPrice?.discountedTotal}
                          step="0.01"
                          value={advanceAmount}
                          onChange={(event) => setAdvanceAmount(event.target.value)}
                          disabled={processing}
                          className="w-full rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white"
                        />
                        {savedPrice && (
                          <div className="rounded-lg bg-[#0A0A0A] p-3 text-[10px]">
                            <div className="flex justify-between text-gray-400">
                              <span>Booking total after discount and tax</span>
                              <span>₹{savedPrice.discountedTotal.toFixed(2)}</span>
                            </div>
                            <div className="mt-1 flex justify-between text-yellow-400">
                              <span>Due before trip</span>
                              <span>₹{(amount ?? savedPrice.discountedTotal).toFixed(2)}</span>
                            </div>
                            <div className="mt-1 flex justify-between text-gray-400">
                              <span>Due after trip completion</span>
                              <span>₹{(amount === null ? 0 : Math.max(0, remaining)).toFixed(2)}</span>
                            </div>
                          </div>
                        )}
                        {!advanceIsValid && (
                          <p className="text-[10px] text-red-400">
                            Advance must be valid, no greater than the booking total, and leave at least ₹1 if a balance remains.
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveAdvance}
                          disabled={processing || !advanceIsValid}
                          className="w-full rounded-lg border border-yellow-400/20 bg-yellow-400/5 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-yellow-400 hover:bg-yellow-400/10 disabled:opacity-50"
                        >
                          {processing ? 'Saving...' : 'Save Advance'}
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}

              {(selectedBooking.extensions || []).length > 0 && (
                <div className="flex flex-col gap-2 border-t border-white/5 pt-4">
                  <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Trip extension charges</span>
                  {selectedBooking.extensions!.map((extension) => (
                    <div key={extension.id} className="rounded-lg border border-white/5 bg-[#0A0A0A] p-3 text-[10px]">
                      <div className="flex justify-between gap-2 text-gray-300">
                        <span>{extension.additionalDays} day(s) · through {formatBookingDateTime(extension.extendedToDate)}</span>
                        <span className="font-bold text-white">₹{extension.totalAmount.toFixed(2)}</span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className={extension.paymentStatus === 'PAID' ? 'text-green-400' : 'text-yellow-400'}>
                          {extension.paymentStatus === 'PAID'
                            ? `Collected${extension.paymentMethod ? ` · ${extension.paymentMethod}` : ''}`
                            : 'Amount due'}
                        </span>
                        {extension.paymentStatus === 'DUE' && selectedBooking.status !== 'REJECTED' && (
                          <div className="flex items-center gap-2">
                            <select
                              aria-label="Extension payment method"
                              value={extensionPaymentMethod}
                              onChange={(event) => setExtensionPaymentMethod(event.target.value as PaymentMethod)}
                              disabled={processing}
                              className="rounded border border-white/10 bg-[#171717] px-2 py-1 text-[10px] text-white"
                            >
                              <option value="Cash">Cash</option>
                              <option value="UPI">UPI</option>
                              <option value="Card">Card</option>
                              <option value="NetBanking">Net Banking</option>
                              <option value="Wallet">Wallet</option>
                              <option value="Other">Other</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleMarkExtensionPaid(extension.id)}
                              disabled={processing}
                              className="rounded bg-green-500/10 px-2 py-1 font-bold text-green-400 hover:bg-green-500/20 disabled:opacity-50"
                            >
                              Mark collected
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Admin actionable panel state updates */}
              <div className="flex flex-col gap-3 border-t border-white/5 pt-4 mt-2">
                {isReadOnly ? (
                  <div className="flex flex-col gap-2">
                    <span className="text-[10px] text-gray-500 font-medium text-center uppercase tracking-widest bg-white/5 py-3 rounded-lg border border-white/5">
                      Archived (Read Only)
                    </span>
                    {selectedBooking.status === 'EXPIRED' && (
                      <button
                        type="button"
                        onClick={handleReopenExpired}
                        disabled={processing}
                        className="w-full rounded-lg border border-yellow-400/30 bg-yellow-400/10 py-2.5 text-[10px] font-extrabold uppercase tracking-widest text-yellow-400 hover:bg-yellow-400/20 disabled:opacity-50"
                      >
                        {processing ? 'Reopening...' : 'Reopen for Admin Review'}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* 1. KYC approval controls */}
                    {selectedBooking.status === 'PENDING_ADMIN_APPROVAL' && (
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          onClick={handleReject}
                          disabled={processing}
                          className="py-2.5 rounded-lg bg-red-600/10 border border-red-600/20 hover:bg-red-600 text-red-500 hover:text-white font-extrabold text-[10px] uppercase tracking-widest transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                        <button
                          onClick={handleApprove}
                          disabled={processing}
                          className="py-2.5 rounded-lg bg-green-600/10 border border-green-600/20 hover:bg-green-600 text-green-500 hover:text-white font-extrabold text-[10px] uppercase tracking-widest transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                      </div>
                    )}

                    {/* 2. Record payment received outside the online checkout flow */}
                    {selectedBooking.status === 'APPROVED_PENDING_PAYMENT' && selectedBooking.payment?.status !== 'COMPLETED' && (
                      <div className="flex flex-col gap-2 rounded-lg border border-yellow-400/20 bg-yellow-400/5 p-3">
                        <label htmlFor="manual-payment-method" className="text-[9px] uppercase tracking-widest text-gray-400 font-bold">
                          Payment received via
                        </label>
                        <select
                          id="manual-payment-method"
                          value={manualPaymentMethod}
                          onChange={(event) => setManualPaymentMethod(event.target.value as PaymentMethod)}
                          disabled={processing}
                          className="w-full rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white focus:border-yellow-400 focus:outline-none"
                        >
                          <option value="Cash">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="Card">Card</option>
                          <option value="NetBanking">Net Banking</option>
                          <option value="Wallet">Wallet</option>
                          <option value="Other">Other</option>
                        </select>
                        <button
                          onClick={handleMarkPaymentReceived}
                          disabled={processing}
                          className="w-full py-3 bg-yellow-400 text-black font-extrabold text-[10px] uppercase tracking-widest rounded-lg hover:bg-yellow-300 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {processing ? 'Recording Payment...' : 'Mark as Paid & Confirm Booking'}
                        </button>
                      </div>
                    )}

                    {/* 3. Start trip logic */}
                    {selectedBooking.status === 'CONFIRMED' && (
                      <button
                        onClick={handleStartTrip}
                        disabled={processing}
                        className="w-full py-3 bg-white text-black font-extrabold text-[10px] uppercase tracking-widest rounded-lg hover:bg-yellow-400 transition-colors cursor-pointer"
                      >
                        Handover Keys - Start Trip (Active)
                      </button>
                    )}

                    {selectedBooking.status === 'ACTIVE' && (
                      <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
                        <div>
                          <span className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Extend Active Trip</span>
                          <p className="mt-1 text-[10px] text-gray-500">
                            Current return: {formatBookingDateTime(selectedBooking.toDate)}. Added days are charged at the daily rate plus 5% tax. Existing booking payment is not changed.
                          </p>
                        </div>
                        <label htmlFor="trip-extension-days" className="text-[10px] font-semibold text-gray-400">
                          Additional days
                        </label>
                        <input
                          id="trip-extension-days"
                          type="number"
                          min={1}
                          max={365}
                          step={1}
                          value={extensionDays}
                          onChange={(event) => setExtensionDays(event.target.value)}
                          disabled={processing}
                          className="w-full rounded-lg border border-white/10 bg-[#171717] px-3 py-2 text-xs text-white"
                        />
                        {Number.isInteger(Number(extensionDays)) && Number(extensionDays) > 0 && Number(extensionDays) <= 365 && (
                          <p className="text-[10px] text-yellow-400">
                            Additional amount due: ₹{(
                              selectedBooking.car.pricePerDay
                              * Number(extensionDays)
                              * 1.05
                            ).toFixed(2)} including tax
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={handleExtendTrip}
                          disabled={processing || !Number.isInteger(Number(extensionDays)) || Number(extensionDays) < 1 || Number(extensionDays) > 365}
                          className="w-full rounded-lg border border-yellow-400/20 bg-yellow-400/5 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-yellow-400 hover:bg-yellow-400/10 disabled:opacity-50"
                        >
                          {processing ? 'Extending...' : 'Extend Trip & Record Amount Due'}
                        </button>
                      </div>
                    )}

                    {/* 4. Complete trip logic */}
                    {selectedBooking.status === 'ACTIVE' && (
                      <button
                        onClick={handleEndTrip}
                        disabled={processing}
                        className="w-full py-3 bg-white text-black font-extrabold text-[10px] uppercase tracking-widest rounded-lg hover:bg-yellow-400 transition-colors cursor-pointer"
                      >
                        Return Vehicle - Trip Completed
                      </button>
                    )}

                    {/* 5. Return check-in closure check log */}
                    {selectedBooking.status === 'COMPLETED' && (
                      <button
                        onClick={handleCloseBooking}
                        disabled={processing}
                        className="w-full py-3 bg-yellow-400 text-black font-extrabold text-[10px] uppercase tracking-widest rounded-lg hover:bg-yellow-300 transition-colors cursor-pointer"
                      >
                        Confirm Fleet Check-in (Close Booking)
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={handleDeleteBooking}
                  disabled={processing}
                  className="w-full py-3 bg-red-600/10 border border-red-600/25 text-red-400 hover:bg-red-600 hover:text-white disabled:opacity-50 font-extrabold text-[10px] uppercase tracking-widest rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {processing ? 'Processing...' : 'Delete Booking'}
                </button>
              </div>

            </div>
          ) : (
            <div className="glass-panel rounded-2xl p-10 text-center text-xs text-gray-500 border border-white/5">
              Select a booking from the database table to review KYC files and transition rental status.
            </div>
          )}
        </div>

      </div>

      {showInvoice && selectedBooking?.invoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white text-slate-800 shadow-2xl">
            {(() => {
              const amounts = getBookingInvoiceAmounts(selectedBooking);
              return (
                <div className="p-6 sm:p-10">
                  <div className="flex flex-col gap-5 border-b-4 border-yellow-500 pb-6 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-sm font-black tracking-[0.25em] text-slate-900">FITBROS</p>
                      <p className="mt-1 text-xs text-slate-500">Car Rental Invoice</p>
                    </div>
                    <div className="sm:text-right">
                      <h3 className="text-2xl font-extrabold tracking-wide">INVOICE</h3>
                      <p className="mt-1 font-mono text-sm">{selectedBooking.invoice.invoiceNumber}</p>
                      <p className="text-xs text-slate-500">
                        Issued {new Date(selectedBooking.invoice.issuedAt || selectedBooking.payment?.createdAt || selectedBooking.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 py-6 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">Bill to</p>
                      <p className="font-bold">{selectedBooking.user?.name || 'Customer'}</p>
                      <p className="text-sm text-slate-600">{selectedBooking.user?.email}</p>
                      <p className="text-sm text-slate-600">{selectedBooking.user?.phone}</p>
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">Rental details</p>
                      <p className="font-bold">{selectedBooking.car.name}</p>
                      <p className="text-sm text-slate-600">{formatBookingDateTime(selectedBooking.fromDate)}</p>
                      <p className="text-sm text-slate-600">to {formatBookingDateTime(selectedBooking.toDate)} · {amounts.days} day(s)</p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-sm">
                      <thead className="bg-slate-100 text-[10px] uppercase tracking-wider text-slate-500">
                        <tr><th className="p-3">Description</th><th className="p-3">Days</th><th className="p-3">Daily rate</th><th className="p-3 text-right">Amount</th></tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-slate-200">
                          <td className="p-3 font-semibold">Vehicle rental — {selectedBooking.car.name}</td>
                          <td className="p-3">{amounts.days}</td>
                          <td className="p-3">₹{amounts.rate.toFixed(2)}</td>
                          <td className="p-3 text-right font-semibold">₹{amounts.subtotal.toFixed(2)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="ml-auto mt-5 max-w-xs space-y-2 text-sm">
                    <div className="flex justify-between"><span>Subtotal</span><span>₹{amounts.subtotal.toFixed(2)}</span></div>
                    <div className="flex justify-between text-green-700"><span>Discount</span><span>-₹{amounts.discount.toFixed(2)}</span></div>
                    <div className="flex justify-between"><span>Tax (5%)</span><span>₹{amounts.tax.toFixed(2)}</span></div>
                    <div className="flex justify-between border-t-2 border-slate-800 pt-3 text-lg font-extrabold"><span>Total paid</span><span>₹{amounts.total.toFixed(2)}</span></div>
                    <p className="pt-1 text-right text-xs text-slate-500">
                      Paid via {selectedBooking.payment?.method || 'N/A'}
                      {selectedBooking.balancePayment?.status === 'COMPLETED' && selectedBooking.balancePayment.method
                        ? ` + ${selectedBooking.balancePayment.method}`
                        : ''} · {selectedBooking.balancePayment?.status === 'COMPLETED' ? 'COMPLETED' : selectedBooking.payment?.status || 'N/A'}
                    </p>
                  </div>

                  <div className="mt-8 flex flex-col-reverse justify-between gap-3 border-t border-slate-200 pt-5 sm:flex-row">
                    <p className="self-center text-xs text-slate-500">Thank you for choosing FitBros Car Rental.</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setShowInvoice(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold">Close</button>
                      <button type="button" onClick={handlePrintInvoice} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
                        <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-4xl max-h-[90vh] glass-panel rounded-2xl border border-white/10 p-6 flex flex-col gap-4 overflow-hidden">
            <div className="flex justify-between items-center border-b border-white/5 pb-3">
              <h3 className="font-luxury font-bold text-white text-base">{previewTitle}</h3>
              <div className="flex items-center gap-3">
                <a
                  href={`${previewUrl}${previewUrl.includes('?') ? '&' : '?'}download=1`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-yellow-400 hover:text-yellow-300"
                >
                  <Download className="w-4 h-4" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl(null);
                    setPreviewTitle('');
                  }}
                  className="p-1 hover:bg-white/5 rounded-lg text-gray-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 flex items-center justify-center overflow-auto min-h-0">
              <iframe
                src={previewUrl}
                title={previewTitle}
                className="w-full h-[70vh] rounded-lg bg-white"
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
