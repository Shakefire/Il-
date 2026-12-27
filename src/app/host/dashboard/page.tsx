"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Plus,
  Home,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Eye,
  Send,
  Loader2,
  DollarSign,
  Calendar,
  Lock,
  ArrowRight,
  ShieldCheck,
  Building,
  User,
  CreditCard,
  Trash2,
  CalendarCheck,
  CalendarX,
  TrendingUp,
  Layers,
  RotateCcw,
  Landmark,
  Wallet,
  ArrowUpRight,
  Edit2,
  X,
  AlertCircle,
} from "lucide-react";
import BankAccountInput, { BankAccountValue } from "@/components/bank/BankAccountInput";
import HostDashboardTabs from "@/components/host-dashboard/HostDashboardTabs";
import OverviewPanel from "@/components/host-dashboard/OverviewPanel";
import SettingsPanel from "@/components/host-dashboard/SettingsPanel";
import HostCountdown from "@/components/host-dashboard/HostCountdown";
import { PropertyDiscountsPanel } from "@/components/host/PropertyDiscountsPanel";
import type { HostDashboardTab, HostDashboardStats } from "@/components/host-dashboard/types";
import { api } from "@/lib/api";
import { validateHostWithdrawRequest } from "@/lib/phase7-guest-host-ui";
import { formatNaira } from "@/lib/utils";
import {
  hostBookingStatusLabel,
  hostPayoutStatusLabel,
  HostMessages,
} from "@/lib/host-messages";
import { useAuth } from "@/context/AuthContext";
import { motion, AnimatePresence, useSpring, useTransform, type Variants } from "framer-motion";

// ── Physics-Grade Springs (Precision Tool: High Damping, High Stiffness, Zero Bounce) ──
const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.04,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 14, filter: "blur(4px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: {
      type: "spring",
      stiffness: 400,
      damping: 32,
    },
  },
};

function AnimatedNumber({
  value,
  prefix = "",
  suffix = "",
}: {
  value: number;
  prefix?: string;
  suffix?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const spring = useSpring(0, { stiffness: 350, damping: 32 });
  const display = useTransform(spring, (latest) => {
    return `${prefix}${Math.round(latest).toLocaleString("en-NG")}${suffix}`;
  });

  useEffect(() => {
    setMounted(true);
    spring.set(value);
  }, [spring, value]);

  if (!mounted) {
    return <span>{prefix}{value.toLocaleString("en-NG")}{suffix}</span>;
  }

  return <motion.span>{display}</motion.span>;
}

function AnimatedCurrency({ value }: { value: number }) {
  const [mounted, setMounted] = useState(false);
  const spring = useSpring(0, { stiffness: 350, damping: 32 });
  const display = useTransform(spring, (latest) => {
    return formatNaira(Math.round(latest));
  });

  useEffect(() => {
    setMounted(true);
    spring.set(value);
  }, [spring, value]);

  if (!mounted) {
    return <span>{formatNaira(value)}</span>;
  }

  return <motion.span>{display}</motion.span>;
}

interface HostProperty {
  id: string;
  slug: string;
  title: string;
  propertyType: string;
  spaceType: string;
  city: string;
  neighborhood: string;
  pricePerNight: number;
  status: "DRAFT" | "PENDING_REVIEW" | "PUBLISHED" | "REJECTED" | "SUSPENDED" | "ARCHIVED";
  rejectionReason?: string;
  coverImage: string;
  createdAt: string;
}

interface HostBooking {
  id: string;
  referenceCode: string;
  propertyId: string;
  propertyTitle: string;
  propertyCity: string;
  propertyNeighborhood?: string;
  guestFirstName: string;
  guestLastName: string;
  guestEmail: string;
  guestPhone: string;
  guestCount?: number;
  totalGuests?: number;
  startDate?: string;
  checkInDate?: string;
  endDate?: string;
  checkOutDate?: string;
  totalNights?: number;
  numberOfNights?: number;
  nightlyPrice?: number;
  totalPrice?: number;
  totalAmount?: number;
  accommodationSubtotal?: number;
  hostCommissionPct?: number;
  hostCommissionAmount?: number;
  paystackFeeAmount?: number;
  hostNetAmount?: number;
  bookingStatus?: string;
  status?: string;
  hostResponse?: string | null;
  hostResponseDeadlineAt?: string | null;
  paymentDeadlineAt?: string | null;
  paymentStatus?: string;
  paymentReference?: string;
  createdAt: string;
}

interface HostPayout {
  id: string;
  bookingId: string;
  amount: number;
  currency: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: "SCHEDULED" | "READY_FOR_PAYOUT" | "PROCESSING" | "DISBURSED" | "PAID" | "HELD" | "FAILED" | "CANCELLED" | "REVERSED" | string;
  transferStatus?: string | null;
  transferFailureReason?: string | null;
  scheduledFor: string;
  disbursedAt?: string;
  paystackTransferRef?: string;
  notes?: string;
  createdAt: string;
  bookingRef: string;
  propertyName: string;
  checkInDate: string;
  checkOutDate: string;
}

export default function HostDashboardPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, authError } = useAuth();
  const [properties, setProperties] = useState<HostProperty[]>([]);
  const [bookings, setBookings] = useState<HostBooking[]>([]);
  const [activeTab, setActiveTab] = useState<HostDashboardTab>(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t && ["overview", "listings", "bookings", "calendar", "payouts", "settings"].includes(t)) {
        return t as HostDashboardTab;
      }
    }
    return "overview";
  });
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingActionId, setBookingActionId] = useState<string | null>(null);
  const [bookingActionError, setBookingActionError] = useState<string | null>(null);
  const [hostCountdownTick, setHostCountdownTick] = useState(0);
  const [payouts, setPayouts] = useState<HostPayout[]>([]);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const [wallet, setWallet] = useState<{
    balances: {
      pending: number;
      available: number;
      processing: number;
      paid: number;
      totalEarnings?: number;
      failedWithdrawalCount?: number;
      failedWithdrawals?: number;
    };
    bank?: { verified?: boolean; accountNumberMasked?: string; bankName?: string | null };
    feePolicy?: { note?: string };
  } | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawNotice, setWithdrawNotice] = useState<string | null>(null);
  const [calendarSelectedPropId, setCalendarSelectedPropId] = useState<string>("");
  const [calendarBlocks, setCalendarBlocks] = useState<any[]>([]);
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [calBlockStart, setCalBlockStart] = useState("");
  const [calBlockEnd, setCalBlockEnd] = useState("");
  const [isCalBlocking, setIsCalBlocking] = useState(false);
  const [calMessage, setCalMessage] = useState<string | null>(null);
  const [stats, setStats] = useState<HostDashboardStats | null>(null);

  // Availability modal states
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [showDiscountsModal, setShowDiscountsModal] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState<HostProperty | null>(null);
  const [availabilityBlocks, setAvailabilityBlocks] = useState<any[]>([]);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [isBlocking, setIsBlocking] = useState(false);
  const [availabilityMessage, setAvailabilityMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !authError) {
      router.push("/login?next=/host/dashboard");
    }
  }, [isLoading, isAuthenticated, router]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [onboardingStatus, setOnboardingStatus] = useState<any>(null);

  // Edit Listing Modal States
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingProperty, setEditingProperty] = useState<HostProperty | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTagline, setEditTagline] = useState("");
  const [editPropertyType, setEditPropertyType] = useState("Serviced Apartment");
  const [editSpaceType, setEditSpaceType] = useState("Entire place");
  const [editCity, setEditCity] = useState("Abuja");
  const [editNeighborhood, setEditNeighborhood] = useState("");
  const [editState, setEditState] = useState("FCT");
  const [editPricePerNight, setEditPricePerNight] = useState<number>(85000);
  const [editBedrooms, setEditBedrooms] = useState(2);
  const [editBathrooms, setEditBathrooms] = useState(2);
  const [editBeds, setEditBeds] = useState(2);
  const [editMaxGuests, setEditMaxGuests] = useState(4);
  const [editPowerType, setEditPowerType] = useState("Solar + Inverter");
  const [editPowerDescription, setEditPowerDescription] = useState("");
  const [editInternetDescription, setEditInternetDescription] = useState("");
  const [editSecurityDescription, setEditSecurityDescription] = useState("");
  const [editCoverImage, setEditCoverImage] = useState("");
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editDescription, setEditDescription] = useState("");
  const [editAmenities, setEditAmenities] = useState<string[]>([]);
  const [editExactAddress, setEditExactAddress] = useState("");
  const [editUnitNumber, setEditUnitNumber] = useState("");
  const [editContactName, setEditContactName] = useState("");
  const [editContactPhone, setEditContactPhone] = useState("");
  const [editContactEmail, setEditContactEmail] = useState("");
  const [editAccessGateCode, setEditAccessGateCode] = useState("");
  const [editCheckInInstructions, setEditCheckInInstructions] = useState("");
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const [editUploadingField, setEditUploadingField] = useState<string | null>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);
  const [editActiveUploadField, setEditActiveUploadField] = useState<string | null>(null);

  const AMENITY_OPTIONS = [
    "WiFi", "Air Conditioning", "Swimming Pool", "Gym / Fitness Centre", "Parking",
    "Fully Equipped Kitchen", "Washing Machine", "Dryer", "Dishwasher", "Smart TV",
    "Work Desk", "Elevator / Lift", "CCTV Security", "24-hr Security", "Intercom",
    "Backup Generator", "Solar Power", "Inverter Power", "Water Heater", "Bathtub",
    "Balcony", "Garden / Outdoor Space", "BBQ Grill", "Dining Area", "Pet Friendly",
  ];

  const toggleAmenity = (amenity: string) => {
    setEditAmenities((prev) =>
      prev.includes(amenity) ? prev.filter((a) => a !== amenity) : [...prev, amenity]
    );
  };

  const handleEditFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const field = editActiveUploadField;
    e.target.value = "";
    if (!file || !field) return;

    if (file.size > 15 * 1024 * 1024) {
      alert("File too large. Max 15MB.");
      return;
    }

    setEditUploadingField(field);
    try {
      const { compressFile } = await import("@/lib/imageCompression");
      const base64 = await compressFile(file);
      const uploadRes = await api.uploadImage(base64, "listings");
      if (uploadRes?.url) {
        if (field === "cover") {
          setEditCoverImage(uploadRes.url);
        } else if (field === "gallery") {
          setEditImages((prev) => [...prev, uploadRes.url]);
        }
      }
    } catch (err: any) {
      alert(err.message || "Upload failed.");
    } finally {
      setEditUploadingField(null);
    }
  };

  const triggerEditUpload = (field: string) => {
    setEditActiveUploadField(field);
    if (editFileInputRef.current) {
      editFileInputRef.current.accept = "image/*";
      editFileInputRef.current.click();
    }
  };

  const openEditModal = async (prop: HostProperty) => {
    // Reset all fields to defaults first
    setEditTitle(prop.title);
    setEditTagline("");
    setEditPropertyType(prop.propertyType || "Serviced Apartment");
    setEditSpaceType(prop.spaceType || "Entire place");
    setEditCity(prop.city || "Abuja");
    setEditNeighborhood(prop.neighborhood || "");
    setEditState(prop.city === "Lagos" ? "Lagos State" : "FCT");
    setEditPricePerNight(prop.pricePerNight || 85000);
    setEditCoverImage(prop.coverImage || "");
    setEditImages([]);
    setEditDescription("");
    setEditAmenities([]);
    setEditPowerType("Solar + Inverter");
    setEditPowerDescription("");
    setEditInternetDescription("");
    setEditSecurityDescription("");
    setEditExactAddress("");
    setEditUnitNumber("");
    setEditContactName("");
    setEditContactPhone("");
    setEditContactEmail("");
    setEditAccessGateCode("");
    setEditCheckInInstructions("");
    setEditingProperty(prop);
    setShowEditModal(true);

    // Fetch full property record in background to populate all fields
    try {
      const res = await fetch(`/api/host/properties/${prop.id}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        const p = data.property || data;
        setEditTitle(p.title || prop.title);
        setEditTagline(p.tagline || "");
        setEditPropertyType(p.propertyType || prop.propertyType || "Serviced Apartment");
        setEditSpaceType(p.spaceType || prop.spaceType || "Entire place");
        setEditCity(p.city || prop.city || "Abuja");
        setEditNeighborhood(p.neighborhood || prop.neighborhood || "");
        setEditState(p.state || (p.city === "Lagos" ? "Lagos State" : "FCT"));
        setEditPricePerNight(p.hostBasePrice || p.pricePerNight || prop.pricePerNight || 85000);
        setEditBedrooms(p.bedrooms ?? 2);
        setEditBathrooms(p.bathrooms ?? 2);
        setEditBeds(p.beds ?? 2);
        setEditMaxGuests(p.maxGuests ?? 4);
        setEditPowerType(p.powerType || "Solar + Inverter");
        setEditPowerDescription(p.powerDescription || "");
        setEditInternetDescription(p.internetDescription || "");
        setEditSecurityDescription(p.securityDescription || "");
        setEditCoverImage(p.coverImage || prop.coverImage || "");
        const imagesList = Array.isArray(data.images) ? data.images : (Array.isArray(p.images) ? p.images : []);
        const amenitiesList = Array.isArray(data.amenities) ? data.amenities : (Array.isArray(p.amenities) ? p.amenities : []);
        setEditImages(imagesList.map((img: any) => img.url || img));
        setEditDescription(p.description || "");
        setEditAmenities(amenitiesList.map((a: any) => a.name || a));
        // Private / quarantined details (top-level data.privateDetails)
        const pvd = data.privateDetails || p.privateDetails || p;
        setEditExactAddress(pvd.exactAddress || "");
        setEditUnitNumber(pvd.unitNumber || "");
        setEditContactName(pvd.contactName || "");
        setEditContactPhone(pvd.contactPhone || "");
        setEditContactEmail(pvd.contactEmail || "");
        setEditAccessGateCode(pvd.accessGateCode || "");
        setEditCheckInInstructions(pvd.checkInInstructions || "");
      }
    } catch {
      // Modal already open with basic fields — fine
    }
  };

  const handleUpdateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProperty) return;
    if (!editPricePerNight || editPricePerNight <= 0) {
      alert("Please enter a valid nightly rate greater than ₦0.");
      return;
    }
    setIsEditSubmitting(true);
    try {
      await api.updateHostProperty(editingProperty.id, {
        title: editTitle,
        tagline: editTagline,
        propertyType: editPropertyType,
        spaceType: editSpaceType,
        city: editCity,
        neighborhood: editNeighborhood,
        state: editState,
        hostBasePrice: Number(editPricePerNight),
        pricePerNight: Math.round(Number(editPricePerNight) * 1.10),
        bedrooms: Number(editBedrooms),
        bathrooms: Number(editBathrooms),
        beds: Number(editBeds),
        maxGuests: Number(editMaxGuests),
        powerType: editPowerType,
        powerDescription: editPowerDescription,
        internetDescription: editInternetDescription,
        securityDescription: editSecurityDescription,
        coverImage: editCoverImage,
        images: editImages,
        description: editDescription,
        amenities: editAmenities,
        exactAddress: editExactAddress,
        unitNumber: editUnitNumber,
        contactName: editContactName,
        contactPhone: editContactPhone,
        contactEmail: editContactEmail,
        accessGateCode: editAccessGateCode,
        checkInInstructions: editCheckInInstructions,
      });
      setShowEditModal(false);
      setEditingProperty(null);
      setActionMessage("Listing updated successfully!");
      loadProperties();
    } catch (err: any) {
      alert(err.message || "Failed to update listing.");
    } finally {
      setIsEditSubmitting(false);
    }
  };

  // Host Payout Bank Account Edit Modal States
  const [showEditBankModal, setShowEditBankModal] = useState(false);
  const [bankModalValue, setBankModalValue] = useState<BankAccountValue | null>(null);
  const [savingBank, setSavingBank] = useState(false);
  const [bankSuccessNotice, setBankSuccessNotice] = useState<string | null>(null);
  const [bankErrorNotice, setBankErrorNotice] = useState<string | null>(null);

  const handleSavePayoutAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankModalValue?.isResolved || !bankModalValue?.isConfirmed) return;
    setSavingBank(true);
    setBankErrorNotice(null);
    try {
      const res = await api.updateHostPayoutAccount({
        bankCode: bankModalValue.bankCode,
        accountNumber: bankModalValue.accountNumber,
      });
      setBankSuccessNotice(res.message || "Payout bank account updated successfully!");
      setShowEditBankModal(false);
      loadOnboardingStatus();
      loadPayouts();
    } catch (err: any) {
      setBankErrorNotice(err.message || "Failed to update payout account.");
    } finally {
      setSavingBank(false);
    }
  };
  const [isBannerDismissed, setIsBannerDismissed] = useState(false);
  const [showRemainingStepsModal, setShowRemainingStepsModal] = useState(false);

  // New Property Form State
  const [title, setTitle] = useState("");
  const [propertyType, setPropertyType] = useState("Serviced Apartment");
  const [spaceType, setSpaceType] = useState("Entire place");
  const [city, setCity] = useState("Abuja");
  const [neighborhood, setNeighborhood] = useState("Maitama");
  const [state, setState] = useState("FCT");
  const [pricePerNight, setPricePerNight] = useState<number>(85000);
  const [bedrooms, setBedrooms] = useState(2);
  const [bathrooms, setBathrooms] = useState(2);
  const [beds, setBeds] = useState(2);
  const [maxGuests, setMaxGuests] = useState(4);
  const [powerType, setPowerType] = useState("Solar + Inverter");
  const [coverImage, setCoverImage] = useState(
    "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80"
  );
  const [description, setDescription] = useState(
    "Spacious, serene retreat with 24/7 dedicated solar inverter power, uninterrupted high-speed Wi-Fi, and 24-hour estate gate security."
  );
  // Quarantined details
  const [exactAddress, setExactAddress] = useState("");
  const [unitNumber, setUnitNumber] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [accessGateCode, setAccessGateCode] = useState("");

  const loadProperties = async () => {
    setLoading(true);
    try {
      const res = await api.getHostProperties();
      const list = Array.isArray(res) ? res : (res?.properties || []);
      setProperties(list);
    } catch (err: any) {
      console.warn("Could not load host properties:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadBookings = async () => {
    setLoadingBookings(true);
    try {
      const res = await api.getHostBookings();
      if (res && res.bookings) {
        setBookings(res.bookings);
      }
    } catch (err: any) {
      console.warn("Could not load host bookings:", err);
    } finally {
      setLoadingBookings(false);
    }
  };

  const loadStats = async () => {
    try {
      const res = await api.getHostDashboard();
      if (res) {
        setStats(res);
        if (Array.isArray(res.properties) && res.properties.length > 0) {
          setProperties((prev) => (prev.length === 0 ? res.properties : prev));
        }
      }
    } catch (err: any) {
      console.warn("Could not load host dashboard stats:", err);
    }
  };

  const openAvailabilityModal = async (prop: HostProperty) => {
    setSelectedProperty(prop);
    setShowAvailabilityModal(true);
    setAvailabilityMessage(null);
    setLoadingAvailability(true);
    try {
      const res = await api.getHostPropertyAvailability(prop.id);
      if (res && res.blocks) {
        setAvailabilityBlocks(res.blocks);
      }
    } catch (err: any) {
      console.warn("Could not load availability:", err);
    } finally {
      setLoadingAvailability(false);
    }
  };

  const openDiscountsModal = (prop: HostProperty) => {
    setSelectedProperty(prop);
    setShowDiscountsModal(true);
  };

  const handleBlockDates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProperty || !blockStart || !blockEnd) return;
    setIsBlocking(true);
    setAvailabilityMessage(null);
    try {
      await api.blockHostPropertyDates(selectedProperty.id, {
        startDate: blockStart,
        endDate: blockEnd,
      });
      setAvailabilityMessage("Dates successfully blocked from public search.");
      setBlockStart("");
      setBlockEnd("");
      const res = await api.getHostPropertyAvailability(selectedProperty.id);
      if (res && res.blocks) {
        setAvailabilityBlocks(res.blocks);
      }
    } catch (err: any) {
      alert(err.message || "Failed to block dates.");
    } finally {
      setIsBlocking(false);
    }
  };

  const handleUnblockDates = async (blockId: string) => {
    if (!selectedProperty) return;
    try {
      await api.unblockHostPropertyDates(selectedProperty.id, blockId);
      setAvailabilityMessage("Dates unblocked and returned to public inventory.");
      const res = await api.getHostPropertyAvailability(selectedProperty.id);
      if (res && res.blocks) {
        setAvailabilityBlocks(res.blocks);
      }
    } catch (err: any) {
      alert(err.message || "Failed to unblock dates.");
    }
  };

  const handleDeleteProperty = async (propId: string) => {
    const prop = properties.find((p) => p.id === propId);
    const archiveFirst = confirm(
      `Archive "${prop?.title || "this listing"}"?\n\nArchive hides it from the marketplace and keeps all bookings, payments, payouts, and ledger history.\n\nOK = Archive\nCancel = stop (use Delete only for empty drafts with no history)`
    );
    if (!archiveFirst) {
      const hardDelete = confirm(
        "Hard-delete is only allowed for empty listings with no booking or financial history. Continue?"
      );
      if (!hardDelete) return;
      try {
        const result = await api.deleteHostProperty(propId, false, "delete");
        setActionMessage(result.message || "Empty listing deleted.");
        loadProperties();
        loadStats();
      } catch (err: any) {
        if (err.requiresConfirmation || err.hasFinancialHistory) {
          if (confirm(`${err.message}\n\nOK to archive instead (history preserved).`)) {
            try {
              const result = await api.deleteHostProperty(propId, true, "archive");
              setActionMessage(result.message || "Listing archived. Financial history preserved.");
              loadProperties();
              loadStats();
            } catch (retryErr: any) {
              alert(retryErr.message || "Failed to archive property.");
            }
          }
          return;
        }
        alert(err.message || "Failed to delete property.");
      }
      return;
    }
    try {
      const result = await api.deleteHostProperty(propId, false, "archive");
      setActionMessage(result.message || "Listing archived and hidden from marketplace.");
      loadProperties();
      loadStats();
    } catch (err: any) {
      if (err.requiresConfirmation) {
        if (confirm(`${err.message}\n\nOK to archive anyway (reservations and finances stay intact).`)) {
          try {
            const result = await api.deleteHostProperty(propId, true, "archive");
            setActionMessage(result.message || "Listing archived. History preserved.");
            loadProperties();
            loadStats();
          } catch (retryErr: any) {
            alert(retryErr.message || "Failed to archive property.");
          }
        }
      } else {
        alert(err.message || "Failed to archive property.");
      }
    }
  };

  const loadOnboardingStatus = async () => {
    try {
      const res = await api.getHostOnboardingStatus();
      if (res) {
        setOnboardingStatus(res);
      }
    } catch (err: any) {
      console.warn("Could not load onboarding status:", err);
    }
  };

  const loadPayouts = async () => {
    setLoadingPayouts(true);
    try {
      const [res, walletRes] = await Promise.all([
        api.getHostPayouts(),
        api.getHostWallet().catch(() => null),
      ]);
      if (res && res.payouts) {
        setPayouts(res.payouts);
      }
      if (walletRes?.wallet) {
        setWallet(walletRes.wallet);
      }
    } catch (err: any) {
      console.warn("Could not load host payouts:", err);
    } finally {
      setLoadingPayouts(false);
    }
  };

  const handleWithdrawAvailable = async () => {
    const availableNow = wallet?.balances?.available || 0;
    const typedAmount = withdrawAmount.trim() ? Math.floor(Number(withdrawAmount)) : availableNow;
    const gate = validateHostWithdrawRequest({
      availableNaira: availableNow,
      requestedNaira: typedAmount,
      bankVerified: !!wallet?.bank?.verified,
      pendingNaira: wallet?.balances?.pending || 0,
    });
    if (!gate.ok) {
      setWithdrawNotice(gate.message);
      return;
    }
    setWithdrawBusy(true);
    setWithdrawNotice(null);
    try {
      const result = await api.requestHostWithdrawal(gate.amountNaira);
      setWithdrawNotice(result.message || "Withdrawal submitted.");
      await loadPayouts();
    } catch (err: any) {
      setWithdrawNotice(err.message || "Withdrawal failed");
    } finally {
      setWithdrawBusy(false);
    }
  };

  const loadCalendarForProperty = async (propId: string) => {
    if (!propId) return;
    setLoadingCalendar(true);
    setCalMessage(null);
    try {
      const res = await api.getHostPropertyAvailability(propId);
      if (res && res.blocks) {
        setCalendarBlocks(res.blocks);
      }
    } catch (err: any) {
      console.warn("Could not load calendar blocks:", err);
    } finally {
      setLoadingCalendar(false);
    }
  };

  const handleCalendarBlockDates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calendarSelectedPropId || !calBlockStart || !calBlockEnd) return;
    setIsCalBlocking(true);
    setCalMessage(null);
    try {
      await api.blockHostPropertyDates(calendarSelectedPropId, {
        startDate: calBlockStart,
        endDate: calBlockEnd,
      });
      setCalMessage("Dates successfully blocked from public inventory.");
      setCalBlockStart("");
      setCalBlockEnd("");
      loadCalendarForProperty(calendarSelectedPropId);
    } catch (err: any) {
      alert(err.message || "Failed to block dates.");
    } finally {
      setIsCalBlocking(false);
    }
  };

  const handleCalendarUnblockDates = async (blockId: string) => {
    if (!calendarSelectedPropId) return;
    try {
      await api.unblockHostPropertyDates(calendarSelectedPropId, blockId);
      setCalMessage("Dates unblocked and returned to public inventory.");
      loadCalendarForProperty(calendarSelectedPropId);
    } catch (err: any) {
      alert(err.message || "Failed to unblock dates.");
    }
  };

  useEffect(() => {
    loadProperties();
    loadBookings();
    loadStats();
    loadOnboardingStatus();
    loadPayouts();
  }, []);

  // Display-only host response countdown for PENDING_HOST rows
  useEffect(() => {
    if (activeTab !== "bookings") return;
    const hasPending = bookings.some(
      (b) => (b.bookingStatus || b.status) === "PENDING_HOST"
    );
    if (!hasPending) return;
    const id = window.setInterval(() => setHostCountdownTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeTab, bookings]);

  useEffect(() => {
    if (properties.length > 0 && !calendarSelectedPropId) {
      setCalendarSelectedPropId(properties[0].id);
      loadCalendarForProperty(properties[0].id);
    }
  }, [properties, calendarSelectedPropId]);

  const handleCreateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setActionMessage(null);

    try {
      await api.createHostProperty({
        title,
        propertyType,
        spaceType,
        city,
        neighborhood,
        state,
        hostBasePrice: Number(pricePerNight),
        pricePerNight: Math.round(Number(pricePerNight) * 1.10),
        bedrooms: Number(bedrooms),
        bathrooms: Number(bathrooms),
        beds: Number(beds),
        maxGuests: Number(maxGuests),
        powerType,
        coverImage,
        description,
        exactAddress,
        unitNumber,
        contactName,
        contactPhone,
        contactEmail,
        accessGateCode,
      });

      setShowCreateModal(false);
      setActionMessage("Property listing created as DRAFT successfully!");
      loadProperties();
    } catch (err: any) {
      alert(err.message || "Failed to create property");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitForReview = async (propId: string) => {
    try {
      const res = await api.submitPropertyForReview(propId);
      setActionMessage(res?.message || "Property published successfully and is now live on Ilé!");
      loadProperties();
    } catch (err: any) {
      alert(err.message || "Failed to publish property");
    }
  };

  const handleRelistProperty = async (propId: string) => {
    if (!confirm("Relist this property? It will return to PUBLISHED status and become bookable again.")) return;
    try {
      await api.relistHostProperty(propId);
      setActionMessage("Property relisted and is now live in search results!");
      loadProperties();
      loadStats();
    } catch (err: any) {
      alert(err.message || "Failed to relist property.");
    }
  };

  const handleUnpublishProperty = async (propId: string) => {
    if (!confirm("Unpublish this listing? It will be set to Draft and hidden from public search, while any upcoming reservations remain fully honoured.")) return;
    try {
      await api.unpublishProperty(propId);
      setActionMessage("Listing unpublished and moved to Draft.");
      loadProperties();
      loadStats();
    } catch (err: any) {
      alert(err.message || "Failed to unpublish property.");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PUBLISHED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={13} />
            Published &amp; Live
          </span>
        );
      case "PENDING_REVIEW":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock size={13} />
            Pending Verification
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle size={13} />
            Action Required / Rejected
          </span>
        );
      case "SUSPENDED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-300">
            <AlertTriangle size={13} />
            Suspended
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-stone-100 text-stone-700 border border-stone-200">
            Draft
          </span>
        );
    }
  };

  const getBookingStatusBadge = (status: string) => {
    const label = hostBookingStatusLabel(status)
    switch (status) {
      case "PENDING_HOST":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-800 border border-orange-200">
            <Clock size={12} />
            {label}
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={12} />
            {label}
          </span>
        );
      case "PAYMENT_PENDING":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock size={12} />
            {label}
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle size={12} />
            {label}
          </span>
        );
      case "COMPLETED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <CheckCircle2 size={12} />
            {label}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-stone-100 text-stone-700 border border-stone-200">
            {label}
          </span>
        );
    }
  };

  const formatHostCountdown = (deadlineIso?: string | null) => {
    void hostCountdownTick;
    if (!deadlineIso) return "—";
    const ms = new Date(deadlineIso).getTime() - Date.now();
    if (Number.isNaN(ms) || ms <= 0) return "Expired (refresh)";
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}:${r.toString().padStart(2, "0")}` : `${r}s`;
  };

  const handleAcceptBooking = async (bookingId: string) => {
    setBookingActionError(null);
    setBookingActionId(bookingId);
    try {
      const res = await api.acceptBooking(bookingId);
      const updated = res.booking;
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? {
                ...b,
                status: updated?.status || "PAYMENT_PENDING",
                bookingStatus: updated?.status || "PAYMENT_PENDING",
                paymentDeadlineAt:
                  res.paymentDeadlineAt || updated?.paymentDeadlineAt || b.paymentDeadlineAt,
                hostResponse: updated?.hostResponse || "ACCEPTED",
              }
            : b
        )
      );
    } catch (err: any) {
      setBookingActionError(err.message || "Could not accept booking.");
      await loadBookings();
    } finally {
      setBookingActionId(null);
    }
  };

  const handleDeclineBooking = async (bookingId: string) => {
    if (
      !confirm(
        "Decline this guest request? The date hold will be released and the guest will be notified. This cannot be undone."
      )
    ) {
      return;
    }
    setBookingActionError(null);
    setBookingActionId(bookingId);
    const customReason = window.prompt("Optional reason for declining (shown to guest):", "");
    try {
      await api.declineBooking(bookingId, customReason?.trim() || "Host declined from dashboard");
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? { ...b, status: "CANCELLED", bookingStatus: "CANCELLED", hostResponse: "DECLINED" }
            : b
        )
      );
    } catch (err: any) {
      setBookingActionError(err.message || "Could not decline booking.");
      await loadBookings();
    } finally {
      setBookingActionId(null);
    }
  };

  const getPaymentStatusBadge = (status: string) => {
    const normalized = (status || "").toUpperCase()
    if (normalized === "SUCCESS" || normalized === "PAID") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Paid
        </span>
      );
    }
    if (normalized === "PENDING" || normalized === "PROCESSING") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          {HostMessages.waitingForGuestPayment}
        </span>
      );
    }
    if (!normalized) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
          No payment yet
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
        Payment update
      </span>
    );
  };

  const getPayoutStatusBadge = (status: string) => {
    const label = hostPayoutStatusLabel(status)
    const normalized = (status || "").toUpperCase()
    switch (normalized) {
      case "DISBURSED":
      case "PAID":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={13} />
            {label}
          </span>
        );
      case "READY_FOR_PAYOUT":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <Clock size={13} />
            {label}
          </span>
        );
      case "SCHEDULED":
      case "HELD":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock size={13} />
            {label}
          </span>
        );
      case "PROCESSING":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Loader2 size={13} className="animate-spin" />
            {label}
          </span>
        );
      case "FAILED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle size={13} />
            {label}
          </span>
        );
      case "REVERSED":
      case "CANCELLED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300">
            <AlertCircle size={13} />
            {label}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-stone-100 text-stone-700 border border-stone-200">
            {label}
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] py-12 px-6 sm:px-8 lg:px-12">
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="max-w-6xl mx-auto space-y-8"
      >
        {/* Top Header */}
        <motion.div
          variants={itemVariants}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E7E5E0] pb-6"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#0B5D45]">
                Overview
              </span>
              {onboardingStatus?.verificationStatus === "APPROVED" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  <ShieldCheck size={13} /> Verified Partner
                </span>
              )}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl text-[#171717] font-normal tracking-tight mt-1">
              {(() => {
                const h = new Date().getHours()
                const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"
                return user?.firstName ? `${part}, ${user.firstName}` : part
              })()}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {user?.role === "admin" && (
              <Link
                href="/admin"
                className="px-4 py-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[14px] font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
              >
                Admin portal
              </Link>
            )}
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="ile-btn-primary"
              aria-label="Create listing"
            >
              <Plus size={16} aria-hidden="true" />
              <span>Create listing</span>
            </button>
          </div>
        </motion.div>

        {/* Verification Status Banner (Sleek full-width alert bar with AnimatePresence) */}
        <AnimatePresence>
          {!isBannerDismissed && onboardingStatus && onboardingStatus.verificationStatus !== "APPROVED" && (
            <motion.div
              variants={itemVariants}
              initial={{ opacity: 0, height: 0, overflow: "hidden" }}
              animate={{ opacity: 1, height: "auto", overflow: "visible" }}
              exit={{ opacity: 0, height: 0, overflow: "hidden" }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              <div className={`w-full ${
                onboardingStatus.verificationStatus === "UNDER_REVIEW"
                  ? "bg-[#F4F8FC] border border-[#CDE1F3]"
                  : "bg-white border border-amber-200/90"
              } rounded-xl p-4 sm:p-5 shadow-[0_2px_8px_-2px_rgba(0,0,0,0.03)] flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden`}>
                {/* Accent bar */}
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                  onboardingStatus.verificationStatus === "UNDER_REVIEW"
                    ? "bg-[#2A75C9]"
                    : "bg-amber-500"
                }`} />

                <div className="space-y-1 pl-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      onboardingStatus.verificationStatus === "UNDER_REVIEW"
                        ? "bg-blue-100 text-blue-800 border border-blue-200"
                        : onboardingStatus.verificationStatus === "ACTION_REQUIRED"
                        ? "bg-amber-100 text-amber-800 border border-amber-200"
                        : "bg-amber-100 text-amber-800 border border-amber-200"
                    }`}>
                      {onboardingStatus.verificationStatus === "UNDER_REVIEW"
                        ? "Review in Progress"
                        : onboardingStatus.verificationStatus === "ACTION_REQUIRED"
                        ? "Action Required"
                        : "Verification Needed"}
                    </span>
                    {onboardingStatus.verificationStatus !== "UNDER_REVIEW" && (
                      <span className="text-xs font-semibold text-[#171717]">
                        Complete Your Host Profile
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-semibold text-[#171717] mt-0.5">
                    {onboardingStatus.verificationStatus === "UNDER_REVIEW"
                      ? "Your host dossier is under priority compliance review"
                      : onboardingStatus.verificationStatus === "ACTION_REQUIRED"
                      ? "Action Required: Update Verification Documents"
                      : "Account verification required to publish listings"}
                  </h3>
                  <p className="text-xs text-[#6B6B67] max-w-2xl leading-relaxed">
                    {onboardingStatus.verificationStatus === "UNDER_REVIEW"
                      ? "Our compliance team is verifying your Nigerian government ID and ownership authority. Review typically completes within 1-2 hours."
                      : onboardingStatus.reviewFeedback
                      ? onboardingStatus.reviewFeedback
                      : "To guarantee guest safety and quality standards across Nigeria, your identity and property ownership documents must be submitted and approved before your listings can be published or booked."}
                  </p>
                </div>

                <div className="flex items-center gap-3 pl-2 md:pl-0 shrink-0">
                  {onboardingStatus.verificationStatus === "UNDER_REVIEW" ? (
                    <div className="flex items-center gap-2 mr-2 text-blue-700 bg-blue-100/70 border border-blue-200/80 px-3 py-1.5 rounded-xl">
                      <Loader2 size={14} className="animate-spin text-blue-600" />
                      <span className="text-xs font-semibold whitespace-nowrap">Pending Admin Approval</span>
                    </div>
                  ) : (
                    <div className="text-right mr-1 hidden sm:block">
                      <span className="text-[10px] text-[#8B8B86] uppercase font-semibold block">Progress</span>
                      <span className="text-sm font-bold text-[#0B5D45]">
                        {onboardingStatus.progressPct || 25}%
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (onboardingStatus.verificationStatus === "UNDER_REVIEW") {
                        router.push("/host/onboarding/status");
                      } else {
                        setShowRemainingStepsModal(true);
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#0B5D45] hover:bg-[#084936] text-white text-xs font-semibold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldCheck size={14} />
                    <span>{onboardingStatus.verificationStatus === "UNDER_REVIEW" ? "Review & Edit Submission" : "Verify Identity"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsBannerDismissed(true)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
                    title="Dismiss alert"
                  >
                    <span className="sr-only">Dismiss</span>
                    ✕
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Operational Performance Summary (Modern elevated stat cards with tactile feedback) */}
        <motion.div variants={itemVariants} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.div
            whileHover={{ y: -4, transition: { type: "spring", stiffness: 450, damping: 32 } }}
            className="p-5 bg-white rounded-xl border border-[#E7E5E0] shadow-[0_2px_8px_-2px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.08)] transition-shadow cursor-default"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6B67] flex items-center justify-between">
              <span>Published Listings</span>
              <Building size={16} className="text-[#0B5D45]" />
            </div>
            <div className="text-3xl font-display font-medium text-[#171717] mt-2">
              <AnimatedNumber value={stats?.published ?? properties.filter((p) => p.status === "PUBLISHED").length} />
            </div>
            <div className="text-xs text-[#8B8B86] mt-1">
              Active in public search
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -4, transition: { type: "spring", stiffness: 450, damping: 32 } }}
            className="p-5 bg-white rounded-xl border border-[#E7E5E0] shadow-[0_2px_8px_-2px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.08)] transition-shadow cursor-default"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6B67] flex items-center justify-between">
              <span>Under Review</span>
              <Clock size={16} className="text-amber-600" />
            </div>
            <div className="text-3xl font-display font-medium text-[#171717] mt-2">
              <AnimatedNumber value={stats?.pending ?? properties.filter((p) => p.status === "PENDING_REVIEW").length} />
            </div>
            <div className="text-xs text-amber-700 mt-1">
              Pending admin verification
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -4, transition: { type: "spring", stiffness: 450, damping: 32 } }}
            className="p-5 bg-white rounded-xl border border-[#E7E5E0] shadow-[0_2px_8px_-2px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.08)] transition-shadow cursor-default"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6B67] flex items-center justify-between">
              <span>Total Reservations</span>
              <Calendar size={16} className="text-[#0B5D45]" />
            </div>
            <div className="text-3xl font-display font-medium text-[#171717] mt-2">
              <AnimatedNumber value={bookings.length} />
            </div>
            <div className="text-xs text-[#8B8B86] mt-1">
              Confirmed &amp; pending stays
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -4, transition: { type: "spring", stiffness: 450, damping: 32 } }}
            className="p-5 bg-white rounded-xl border border-[#E7E5E0] shadow-[0_2px_8px_-2px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.08)] transition-shadow cursor-default"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6B67] flex items-center justify-between">
              <span>Your lifetime earnings</span>
              <TrendingUp size={16} className="text-emerald-600" />
            </div>
            <div className="text-3xl font-display font-medium text-emerald-800 mt-2">
              <AnimatedCurrency value={stats?.earnings?.totalNet || 0} />
            </div>
            <div className="text-xs text-[#8B8B86] mt-1">
              Guest accommodation total: {formatNaira(stats?.earnings?.totalGross || 0)}
            </div>
          </motion.div>
        </motion.div>

        {/* Action alert message */}
        {actionMessage && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-sm flex items-center justify-between">
            <span>{actionMessage}</span>
            <button
              onClick={() => setActionMessage(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Navigation Tabs & Content (Cascaded with Framer Motion) */}
        <motion.div variants={itemVariants} className="space-y-6">
          <HostDashboardTabs
            activeTab={activeTab}
            onChange={setActiveTab}
            counts={{
              properties: properties.length,
              bookings: bookings.length,
              alerts: stats?.alerts?.length || 0,
            }}
          />

        {activeTab === "overview" && (
          <OverviewPanel
            stats={stats}
            pendingRequests={bookings
              .filter((b) => (b.bookingStatus || b.status) === "PENDING_HOST")
              .map((b) => ({
                id: b.id,
                referenceCode: b.referenceCode,
                propertyId: b.propertyId,
                propertyTitle: b.propertyTitle,
                guestFirstName: b.guestFirstName,
                guestLastName: b.guestLastName,
                guestEmail: b.guestEmail,
                guestPhone: b.guestPhone,
                guestCount: b.guestCount || b.totalGuests || 1,
                checkInDate: b.checkInDate || b.startDate || "",
                checkOutDate: b.checkOutDate || b.endDate || "",
                numberOfNights: b.numberOfNights || b.totalNights || 0,
                status: b.status || b.bookingStatus || "PENDING_HOST",
                bookingStatus: b.bookingStatus,
                hostNetAmount: b.hostNetAmount,
                accommodationSubtotal: b.accommodationSubtotal,
                totalAmount: b.totalAmount ?? b.totalPrice,
                hostResponseDeadlineAt: b.hostResponseDeadlineAt,
                paymentDeadlineAt: b.paymentDeadlineAt,
                createdAt: b.createdAt,
              }))}
            walletAvailable={wallet?.balances?.available || stats?.earnings?.wallet?.available || 0}
            onOpenReservations={() => setActiveTab("bookings")}
            onOpenListings={() => setActiveTab("properties")}
            onOpenEarnings={() => setActiveTab("financials")}
            onCreateListing={() => setShowCreateModal(true)}
            nowMs={Date.now() + hostCountdownTick * 0}
          />
        )}

        {activeTab === "settings" && (
          <SettingsPanel
            onboardingStatus={onboardingStatus}
            bankVerified={!!wallet?.bank?.verified}
            bankLabel={
              wallet?.bank?.verified
                ? `${wallet.bank.bankName || "Bank"} · ${wallet.bank.accountNumberMasked || ""}`
                : null
            }
            onOpenBank={() => {
              setActiveTab("financials");
              setShowEditBankModal(true);
            }}
          />
        )}

        {/* Tab: Listings */}
        {activeTab === "properties" && (
          <>
            {/* Status Filters */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "ALL", label: "All Properties", count: properties.length },
                { id: "PUBLISHED", label: "Published & Live", count: properties.filter((p) => p.status === "PUBLISHED").length },
                { id: "PENDING_REVIEW", label: "Pending Review", count: properties.filter((p) => p.status === "PENDING_REVIEW").length },
                { id: "DRAFT", label: "Drafts", count: properties.filter((p) => p.status === "DRAFT").length },
                { id: "REJECTED", label: "Needs Attention", count: properties.filter((p) => p.status === "REJECTED").length },
                { id: "ARCHIVED", label: "Archived", count: properties.filter((p) => p.status === "ARCHIVED").length },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 ${
                    statusFilter === tab.id
                      ? "bg-[#0B5D45] text-white shadow-sm"
                      : "bg-white border border-[#E7E5E0] text-[#6B6B67] hover:text-[#171717]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      statusFilter === tab.id ? "bg-white/20 text-white" : "bg-stone-100 text-[#6B6B67]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20 text-[#6B6B67]">
                <Loader2 size={24} className="animate-spin mr-2 text-[#0B5D45]" />
                <span>Loading your listings...</span>
              </div>
            ) : properties.length === 0 ? (
              <div className="text-center py-16 px-4 bg-white rounded-2xl border border-[#E7E5E0] space-y-4 max-w-lg mx-auto">
                <Building size={40} className="mx-auto text-[#0B5D45]" />
                <h3 className="font-display text-2xl text-[#171717]">No properties listed yet</h3>
                <p className="text-[15px] text-[#6B6B67]">
                  Start hosting on Ilé. Create a listing, specify your 24/7 power setup, and submit for verification.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#0B5D45] text-white text-sm font-medium rounded-xl hover:bg-[#084936] transition-colors cursor-pointer shadow-xs"
                  >
                    <Plus size={16} />
                    <span>Create your first listing</span>
                  </button>
                  <Link
                    href="/become-a-host"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 border border-[#E7E5E0] bg-white hover:bg-stone-50 text-stone-700 text-sm font-medium rounded-xl transition-colors cursor-pointer"
                  >
                    <span>Full Listing Wizard →</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {properties
                  .filter((p) => (statusFilter === "ALL" ? true : p.status === statusFilter))
                  .map((prop) => (
                    <div
                      key={prop.id}
                      className="bg-white rounded-2xl border border-[#E7E5E0] overflow-hidden flex flex-col shadow-sm hover:shadow-md transition-shadow"
                    >
                      <div className="relative aspect-[16/10] bg-[#E7E5E0]">
                        <Image
                          src={prop.coverImage || "/images/placeholder-property.jpg"}
                          alt={prop.title}
                          fill
                          className="object-cover"
                        />
                        <div className="absolute top-3 left-3">{getStatusBadge(prop.status)}</div>
                      </div>

                      {/* Rejection Banner */}
                      {prop.status === "REJECTED" && (
                        <div className="mx-4 mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                          <span className="font-bold">Moderator Notice: </span>
                          <span>{prop.rejectionReason || "Listing needs edits before publication."}</span>
                        </div>
                      )}

                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div>
                          <h3 className="font-medium text-[17px] text-[#171717]">{prop.title}</h3>
                          <p className="text-xs text-[#6B6B67] mt-0.5">
                            {prop.neighborhood}, {prop.city} · {prop.propertyType}
                          </p>
                          <div className="mt-3 font-semibold text-[15px] text-[#171717]">
                            {formatNaira(prop.pricePerNight)}{" "}
                            <span className="text-xs font-normal text-[#6B6B67]">/ night</span>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#E7E5E0] flex flex-wrap items-center justify-between gap-2">
                          {/* Left: Status-specific actions */}
                          <div className="flex items-center gap-2">
                            {/* Draft actions */}
                            {prop.status === "DRAFT" && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(prop)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 text-[#171717] text-xs font-semibold hover:bg-stone-200 border border-[#E7E5E0]"
                                >
                                  <Edit2 size={12} />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSubmitForReview(prop.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B5D45] text-white text-xs font-semibold hover:bg-[#084936]"
                                >
                                  <Send size={12} />
                                  <span>Submit for Review</span>
                                </button>
                              </div>
                            )}

                            {/* Pending review info */}
                            {prop.status === "PENDING_REVIEW" && (
                              <span className="text-xs text-amber-700 italic flex items-center gap-1">
                                <Clock size={12} />
                                <span>Under admin inspection</span>
                              </span>
                            )}

                            {/* Published actions */}
                            {prop.status === "PUBLISHED" && (
                              <div className="flex items-center gap-3">
                                <Link
                                  href={`/stay/${prop.slug}`}
                                  className="inline-flex items-center gap-1 text-xs text-[#0B5D45] font-semibold hover:underline"
                                >
                                  <Eye size={13} />
                                  <span>Live Stay</span>
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(prop)}
                                  className="inline-flex items-center gap-1 text-xs text-[#171717] font-semibold px-2.5 py-1 rounded-lg border border-[#E7E5E0] hover:bg-stone-50"
                                >
                                  <Edit2 size={12} className="text-[#0B5D45]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAvailabilityModal(prop)}
                                  className="inline-flex items-center gap-1 text-xs text-[#171717] font-semibold px-2.5 py-1 rounded-lg border border-[#E7E5E0] hover:bg-stone-50"
                                >
                                  <CalendarCheck size={12} className="text-[#0B5D45]" />
                                  <span>Availability</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDiscountsModal(prop)}
                                  className="inline-flex items-center gap-1 text-xs text-[#171717] font-semibold px-2.5 py-1 rounded-lg border border-[#E7E5E0] hover:bg-stone-50"
                                  aria-label={`Manage discounts for ${prop.title}`}
                                >
                                  <DollarSign size={12} className="text-[#0B5D45]" aria-hidden="true" />
                                  <span>Discounts</span>
                                </button>
                              </div>
                            )}

                            {/* Published actions */}
                            {prop.status === "PUBLISHED" && (
                              <button
                                type="button"
                                onClick={() => handleUnpublishProperty(prop.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 text-[#171717] text-xs font-semibold hover:bg-stone-200 border border-[#E7E5E0] cursor-pointer"
                              >
                                <span>Unpublish</span>
                              </button>
                            )}

                            {/* Rejected actions */}
                            {prop.status === "REJECTED" && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(prop)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 text-[#171717] text-xs font-semibold hover:bg-stone-200 border border-[#E7E5E0]"
                                >
                                  <Edit2 size={12} />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSubmitForReview(prop.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                                >
                                  <Send size={12} />
                                  <span>Resubmit for Review</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRelistProperty(prop.id)}
                                  title="Relist Property"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EDF3F0] text-[#0B5D45] text-xs font-semibold hover:bg-[#D5EAE1] border border-[#0B5D45]/20"
                                >
                                  <RotateCcw size={12} />
                                  <span>Relist</span>
                                </button>
                              </div>
                            )}

                            {/* Archived actions */}
                            {prop.status === "ARCHIVED" && (
                              <button
                                type="button"
                                onClick={() => handleRelistProperty(prop.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EDF3F0] text-[#0B5D45] text-xs font-semibold hover:bg-[#D5EAE1] border border-[#0B5D45]/20"
                              >
                                <RotateCcw size={12} />
                                <span>Relist Property</span>
                              </button>
                            )}

                            {/* Suspended notice (admin moderation required) */}
                            {prop.status === "SUSPENDED" && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-medium border border-rose-200">
                                Suspended by moderation — contact support to appeal
                              </span>
                            )}
                          </div>

                          {/* Right: Property ID and Delete Button */}
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-[#8B8B86]">
                              ID: {prop.id.slice(0, 8)}...
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteProperty(prop.id)}
                              title="Delete Listing"
                              className="p-1.5 text-gray-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </>
        )}

        {/* Tab 2: Guest Reservations Overview */}
        {activeTab === "bookings" && (
          <>
            {loadingBookings ? (
              <div className="flex items-center justify-center py-20 text-[#6B6B67]">
                <Loader2 size={24} className="animate-spin mr-2 text-[#0B5D45]" />
                <span>Loading your guest reservations...</span>
              </div>
            ) : bookings.length === 0 ? (
              <div className="text-center py-16 px-4 bg-white rounded-2xl border border-[#E7E5E0] space-y-4 max-w-lg mx-auto">
                <Calendar size={40} className="mx-auto text-[#0B5D45]" />
                <h3 className="font-display text-2xl text-[#171717]">No reservations yet</h3>
                <p className="text-[15px] text-[#6B6B67]">
                  When guests request your properties, accept or decline within the host window. After accept, status stays payment-pending until the guest pays.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[#4A4A45]">
                  <Link href="/support" className="font-semibold text-[#0B5D45] underline">
                    Open a support case
                  </Link>{" "}
                  about a reservation. Refund requests are reviewed by admin and do not move money.
                </p>
                {bookingActionError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm" role="alert">
                    {bookingActionError}
                  </div>
                )}
                {bookings.some((b) => (b.bookingStatus || b.status) === "PENDING_HOST") && (
                  <div className="p-4 rounded-2xl bg-orange-50 border border-orange-200 text-orange-950 text-sm">
                    <strong>Action needed:</strong>{" "}
                    {bookings.filter((b) => (b.bookingStatus || b.status) === "PENDING_HOST").length}{" "}
                    request(s) awaiting your accept or decline. Countdown is display-only; server deadlines decide expiry.
                  </div>
                )}
                <div className="bg-white rounded-2xl border border-[#E7E5E0] overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[#F8F7F4] border-b border-[#E7E5E0] text-xs uppercase tracking-wider text-[#6B6B67]">
                        <tr>
                          <th className="py-3.5 px-4 font-semibold">Ref / Property</th>
                          <th className="py-3.5 px-4 font-semibold">Guest</th>
                          <th className="py-3.5 px-4 font-semibold">Dates &amp; Stay</th>
                          <th className="py-3.5 px-4 font-semibold">Your earnings</th>
                          <th className="py-3.5 px-4 font-semibold">Status</th>
                          <th className="py-3.5 px-4 font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E5E0]">
                        {bookings.map((b) => {
                          const netPayout = b.hostNetAmount && b.hostNetAmount > 0 ? b.hostNetAmount : 0;
                          const startDate = b.startDate || b.checkInDate || "";
                          const endDate = b.endDate || b.checkOutDate || "";
                          const nights = b.totalNights || b.numberOfNights || 1;
                          const guests = b.guestCount || b.totalGuests || 1;
                          const status = b.bookingStatus || b.status || "";
                          const isPendingHost = status === "PENDING_HOST";
                          const isPaymentPending = status === "PAYMENT_PENDING";
                          const busy = bookingActionId === b.id;

                          return (
                            <tr key={b.id} className="hover:bg-stone-50/50 transition-colors">
                              <td className="py-4 px-4">
                                <div className="font-semibold text-[#171717]">{b.referenceCode}</div>
                                <div className="text-xs text-[#6B6B67] line-clamp-1">{b.propertyTitle}</div>
                                <div className="text-[11px] text-[#8B8B86]">{b.propertyNeighborhood ? `${b.propertyNeighborhood}, ` : ""}{b.propertyCity}</div>
                              </td>
                              <td className="py-4 px-4">
                                <div className="font-medium text-[#171717]">{b.guestFirstName} {b.guestLastName}</div>
                                <div className="text-xs text-[#6B6B67]">{b.guestEmail}</div>
                                <div className="text-[11px] text-[#8B8B86]">{b.guestPhone}</div>
                              </td>
                              <td className="py-4 px-4 whitespace-nowrap">
                                <div className="text-xs font-medium text-[#171717]">
                                  {startDate} → {endDate}
                                </div>
                                <div className="text-xs text-[#6B6B67]">
                                  {nights} {nights === 1 ? "night" : "nights"} · {guests} {guests === 1 ? "guest" : "guests"}
                                </div>
                              </td>
                              <td className="py-4 px-4 whitespace-nowrap">
                                <div className="font-bold text-emerald-800 text-sm">
                                  {formatNaira(netPayout)}
                                </div>
                              </td>
                              <td className="py-4 px-4 whitespace-nowrap">
                                <div className="space-y-1">
                                  {getBookingStatusBadge(status)}
                                  {isPendingHost && (
                                    <div className="text-[11px] font-mono text-orange-800">
                                      Respond in {formatHostCountdown(b.hostResponseDeadlineAt)}
                                    </div>
                                  )}
                                  {isPaymentPending && (
                                    <div className="text-[11px] text-amber-800">
                                      Guest paying · not confirmed yet
                                      {b.paymentDeadlineAt
                                        ? ` · window ${formatHostCountdown(b.paymentDeadlineAt)}`
                                        : ""}
                                    </div>
                                  )}
                                  {!isPendingHost && !isPaymentPending && (
                                    <div>{getPaymentStatusBadge(b.paymentStatus || "")}</div>
                                  )}
                                </div>
                              </td>
                              <td className="py-4 px-4 whitespace-nowrap">
                                {isPendingHost ? (
                                  <div className="flex flex-col gap-2 min-w-[120px]">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleAcceptBooking(b.id)}
                                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B5D45] text-white text-xs font-semibold hover:bg-[#084936] disabled:opacity-50 min-h-[40px]"
                                    >
                                      {busy ? <Loader2 size={14} className="animate-spin" /> : null}
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleDeclineBooking(b.id)}
                                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50 disabled:opacity-50 min-h-[40px]"
                                    >
                                      Decline
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-[#8B8B86]">
                                    {new Date(b.createdAt).toLocaleDateString()}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Tab 3: Calendar & Availability */}
        {activeTab === "calendar" && (
          <div className="space-y-6">
            {/* Property Selector Bar */}
            <div className="p-5 bg-white rounded-2xl border border-[#E7E5E0] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#0B5D45]">
                  Inventory Management
                </span>
                <h2 className="font-display text-xl text-[#171717] mt-0.5">
                  Calendar &amp; Availability Controls
                </h2>
                <p className="text-xs text-[#6B6B67] mt-1">
                  Select a property to view authoritative guest bookings or block dates for owner stays and renovations.
                </p>
              </div>

              {properties.length > 0 && (
                <div className="flex items-center gap-3">
                  <label htmlFor="calendar-property-select" className="text-xs font-semibold text-[#171717] uppercase tracking-wider whitespace-nowrap">
                    Listing:
                  </label>
                  <select
                    id="calendar-property-select"
                    value={calendarSelectedPropId}
                    onChange={(e) => {
                      setCalendarSelectedPropId(e.target.value);
                      loadCalendarForProperty(e.target.value);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-[#E7E5E0] bg-white text-xs font-medium text-[#171717] focus:outline-none focus:border-[#0B5D45]"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.neighborhood}, {p.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {properties.length === 0 ? (
              <div className="text-center py-16 px-4 bg-white rounded-2xl border border-[#E7E5E0] space-y-4 max-w-lg mx-auto">
                <CalendarX size={40} className="mx-auto text-[#0B5D45]" />
                <h3 className="font-display text-2xl text-[#171717]">No properties available</h3>
                <p className="text-[15px] text-[#6B6B67]">
                  Create your first listing to manage calendar dates and availability blocks.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left col: Block new dates */}
                <div className="p-6 bg-white rounded-2xl border border-[#E7E5E0] shadow-sm space-y-4 h-fit">
                  <div className="flex items-center gap-2">
                    <CalendarX size={18} className="text-[#0B5D45]" />
                    <h3 className="font-semibold text-sm text-[#171717]">Block Inventory Dates</h3>
                  </div>
                  <p className="text-xs text-[#6B6B67]">
                    Temporarily hold dates off public search for maintenance, private use, or off-platform holds.
                  </p>

                  {calMessage && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                      <CheckCircle2 size={14} className="text-emerald-700 shrink-0" />
                      <span>{calMessage}</span>
                    </div>
                  )}

                  <form onSubmit={handleCalendarBlockDates} className="space-y-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#171717] uppercase mb-1">
                        Start Date
                      </label>
                      <input
                        required
                        type="date"
                        min={new Date().toISOString().split("T")[0]}
                        value={calBlockStart}
                        onChange={(e) => setCalBlockStart(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E7E5E0] text-xs font-medium focus:outline-none focus:border-[#0B5D45]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#171717] uppercase mb-1">
                        End Date
                      </label>
                      <input
                        required
                        type="date"
                        min={calBlockStart || new Date().toISOString().split("T")[0]}
                        value={calBlockEnd}
                        onChange={(e) => setCalBlockEnd(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E7E5E0] text-xs font-medium focus:outline-none focus:border-[#0B5D45]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isCalBlocking || !calBlockStart || !calBlockEnd}
                      className="w-full py-2.5 px-4 bg-[#0B5D45] text-white text-xs font-semibold rounded-xl hover:bg-[#084936] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      {isCalBlocking ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Blocking Dates...</span>
                        </>
                      ) : (
                        <>
                          <CalendarX size={14} />
                          <span>Block Selected Dates</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>

                {/* Right 2 cols: Active Calendar Restrictions & Bookings */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E7E5E0] shadow-sm p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E7E5E0] pb-3">
                    <h3 className="font-semibold text-sm text-[#171717]">
                      Calendar Restrictions &amp; Bookings ({calendarBlocks.length})
                    </h3>
                    <span className="text-xs text-[#8B8B86]">
                      {properties.find((p) => p.id === calendarSelectedPropId)?.title || "Selected Stay"}
                    </span>
                  </div>

                  {loadingCalendar ? (
                    <div className="py-16 flex justify-center items-center text-xs text-[#6B6B67]">
                      <Loader2 size={20} className="animate-spin mr-2 text-[#0B5D45]" />
                      <span>Loading calendar records...</span>
                    </div>
                  ) : calendarBlocks.length === 0 ? (
                    <div className="text-center py-14 p-4 rounded-xl border border-dashed border-[#E7E5E0] bg-[#FAFAF8]">
                      <CheckCircle2 size={32} className="mx-auto text-[#0B5D45] mb-2" />
                      <h4 className="font-semibold text-sm text-[#171717]">100% Calendar Availability</h4>
                      <p className="text-xs text-[#6B6B67] mt-1 max-w-sm mx-auto">
                        No dates are blocked or locked for this property. It is currently available for guest bookings.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                      {calendarBlocks.map((b) => {
                        const holdKind =
                          b.holdKind ||
                          (b.isConfirmedReservation ||
                          (b.type === "RESERVATION" &&
                            (b.booking?.status === "CONFIRMED" ||
                              b.booking?.status === "COMPLETED"))
                            ? "confirmed"
                            : b.type === "PAYMENT_HOLD" ||
                                b.booking?.status === "PAYMENT_PENDING"
                              ? "payment_hold"
                              : b.type === "REQUEST_HOLD" ||
                                  b.booking?.status === "PENDING_HOST"
                                ? "request_hold"
                                : b.bookingId
                                  ? "other"
                                  : "manual");
                        const isConfirmed = holdKind === "confirmed";
                        const isTempHold =
                          holdKind === "payment_hold" || holdKind === "request_hold";
                        const isManual = holdKind === "manual";
                        return (
                          <div
                            key={b.id}
                            className={`p-3.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                              isConfirmed
                                ? "bg-amber-50/50 border-amber-200 text-amber-900"
                                : isTempHold
                                  ? "bg-sky-50/60 border-sky-200 text-sky-950"
                                  : "bg-stone-50/70 border-stone-200 text-stone-800"
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                {isConfirmed ? (
                                  <span className="inline-flex items-center gap-1 font-bold text-amber-800 text-[11px] px-2 py-0.5 rounded-md bg-amber-100">
                                    <Lock size={10} />
                                    <span>CONFIRMED STAY</span>
                                  </span>
                                ) : isTempHold ? (
                                  <span className="inline-flex items-center gap-1 font-bold text-sky-900 text-[11px] px-2 py-0.5 rounded-md bg-sky-100">
                                    <Lock size={10} />
                                    <span>
                                      {holdKind === "payment_hold"
                                        ? "PAYMENT HOLD · NOT CONFIRMED"
                                        : "REQUEST HOLD · AWAITING HOST"}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-bold text-stone-700 text-[11px] px-2 py-0.5 rounded-md bg-stone-200/80">
                                    <CalendarX size={10} />
                                    <span>MANUAL BLOCK</span>
                                  </span>
                                )}
                                <span className="font-semibold text-xs text-[#171717]">
                                  {b.startDate} → {b.endDate}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#6B6B67]">
                                {isConfirmed
                                  ? "Payment-confirmed reservation. Dates locked against modifications."
                                  : isTempHold
                                    ? "Temporary inventory hold — blocks purchase until pay/expire/cancel. Not a confirmed stay."
                                    : "Blocked by host. Stay dates are suppressed from public search results."}
                              </p>
                            </div>

                            <div>
                              {isManual ? (
                                <button
                                  type="button"
                                  onClick={() => handleCalendarUnblockDates(b.id)}
                                  className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-[11px] font-semibold transition-colors cursor-pointer"
                                >
                                  Unblock
                                </button>
                              ) : (
                                <span className="text-[11px] text-amber-800/80 font-semibold px-2 py-1 rounded bg-amber-100/60">
                                  Authoritative
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Settlements & Financials */}
        {activeTab === "financials" && (
          <div className="space-y-6">
            {/* Success Notice if Payout Account Updated */}
            {bankSuccessNotice && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between text-xs text-emerald-900 animate-in fade-in">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#0B5D45] shrink-0" />
                  <span className="font-semibold">{bankSuccessNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBankSuccessNotice(null)}
                  className="p-1 text-emerald-700 hover:text-emerald-900 rounded cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Top Cards: Bank info & Platform Policy */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Card 1: Verified Settlement Bank Account */}
              <div className="p-5 bg-white rounded-2xl border border-[#E7E5E0] shadow-sm flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B67]">
                    Settlement Bank Account
                  </span>
                  <Landmark size={18} className="text-[#0B5D45]" />
                </div>
                {onboardingStatus?.profile?.bankAccountNumber ? (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-[#171717]">
                        {onboardingStatus.profile.bankName}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        <CheckCircle2 size={11} /> Verified NUBAN
                      </span>
                    </div>
                    <div className="text-sm font-mono text-[#6B6B67] tracking-wider mt-1">
                      •••• •••• {onboardingStatus.profile.bankAccountNumber.slice(-4)}
                    </div>
                    <div className="text-xs text-[#8B8B86] mt-0.5">
                      {onboardingStatus.profile.bankAccountName || "Registered Host Account"}
                    </div>
                  </div>
                ) : (
                  <div>
                    <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                      No NUBAN bank account connected. Required to receive booking settlements.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBankErrorNotice(null);
                        setShowEditBankModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B5D45] hover:underline mt-2 cursor-pointer"
                    >
                      <span>Connect Settlement Bank</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                )}
                <div className="text-[11px] text-[#8B8B86] border-t border-[#E7E5E0] pt-2 flex items-center justify-between">
                  <span>Direct NGN settlement</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBankErrorNotice(null);
                      setShowEditBankModal(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D45] hover:text-[#084936] hover:underline cursor-pointer"
                  >
                    <Edit2 size={11} />
                    <span>{onboardingStatus?.profile?.bankAccountNumber ? "Change Account" : "Add Account"}</span>
                  </button>
                </div>
              </div>

              {/* Card 2: Available to withdraw */}
              <div className="p-5 bg-white rounded-2xl border border-[#E7E5E0] shadow-sm flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B67]">
                    Available to withdraw
                  </span>
                  <Wallet size={18} className="text-emerald-600" />
                </div>
                <div>
                  <div className="text-3xl font-display font-medium text-emerald-800">
                    <AnimatedCurrency value={wallet?.balances?.available || 0} />
                  </div>
                  <div className="text-xs text-[#8B8B86] mt-1">
                    Total {formatNaira(wallet?.balances?.totalEarnings || ((wallet?.balances?.pending || 0) + (wallet?.balances?.available || 0) + (wallet?.balances?.processing || 0) + (wallet?.balances?.paid || 0)))}
                    {" · "}Held {formatNaira(wallet?.balances?.pending || 0)}
                    {" · "}Frozen {formatNaira((wallet?.balances as any)?.frozen || 0)}
                    {" · "}In progress {formatNaira(wallet?.balances?.processing || 0)}
                    {" · "}Successful {formatNaira(wallet?.balances?.paid || 0)}
                    {" · "}Failed attempts {wallet?.balances?.failedWithdrawalCount ?? wallet?.balances?.failedWithdrawals ?? 0}
                  </div>
                </div>
                <label className="block text-[11px] font-semibold text-[#6B6B67]" htmlFor="host-withdraw-amount">
                  Amount to withdraw
                  <input
                    id="host-withdraw-amount"
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    placeholder="Leave blank for the full available balance"
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#E7E5E0] px-3 text-sm text-[#171717]"
                  />
                </label>
                <button
                  type="button"
                  disabled={withdrawBusy || !(wallet?.balances?.available)}
                  onClick={handleWithdrawAvailable}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B5D45] text-white text-xs font-semibold disabled:opacity-50"
                  aria-label="Withdraw available earnings"
                >
                  {withdrawBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUpRight size={14} />}
                  Withdraw
                </button>
                {withdrawNotice && (
                  <p className="text-[11px] text-[#6B6B67]">{withdrawNotice}</p>
                )}
                {wallet?.bank?.verified && (
                  <p className="text-[11px] text-[#8B8B86] border-t border-[#E7E5E0] pt-2">
                    To {wallet.bank.bankName} {wallet.bank.accountNumberMasked}
                  </p>
                )}
              </div>

              {/* Card 3: Paid + Pending */}
              <div className="p-5 bg-white rounded-2xl border border-[#E7E5E0] shadow-sm flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B67]">
                    Paid to bank / Pending
                  </span>
                  <TrendingUp size={18} className="text-blue-600" />
                </div>
                <div>
                  <div className="text-3xl font-display font-medium text-blue-900">
                    <AnimatedCurrency value={wallet?.balances?.paid || 0} />
                  </div>
                  <div className="text-xs text-[#8B8B86] mt-1">
                    Paid out · {formatNaira(wallet?.balances?.pending || 0)} still pending guest check-in
                  </div>
                </div>
                <div className="text-[11px] text-[#8B8B86] border-t border-[#E7E5E0] pt-2">
                  Held earnings are not withdrawable yet. Release follows your payout mode and settlement rules — not host accept alone.
                </div>
              </div>
            </div>

            {/* Platform Settlement Terms Pill */}
            <div className="p-4 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-emerald-950">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={18} className="text-[#0B5D45] shrink-0" />
                <div>
                  <span className="font-bold">Your host rate: </span>
                  <span>
                    You earn 100% of your base nightly rate. Ilé’s fee is included in the guest list price — not taken from your host amount.
                  </span>
                </div>
              </div>
              <span className="font-mono text-[11px] text-[#0B5D45] bg-white px-2.5 py-1 rounded-lg border border-emerald-300 font-semibold shrink-0">
                Host amount: 100% of base rate
              </span>
            </div>

            {/* Payout History & Schedule Table */}
            <div className="bg-white rounded-2xl border border-[#E7E5E0] overflow-hidden shadow-sm">
              <div className="p-4 sm:p-5 border-b border-[#E7E5E0] flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-base text-[#171717]">
                    Payout schedule ({payouts.length})
                  </h3>
                  <p className="text-xs text-[#6B6B67] mt-0.5">
                    Host earnings per confirmed stay. Held amounts are not ready to withdraw.
                  </p>
                </div>
              </div>

              {loadingPayouts ? (
                <div className="flex items-center justify-center py-20 text-[#6B6B67]">
                  <Loader2 size={24} className="animate-spin mr-2 text-[#0B5D45]" />
                  <span>Loading payouts…</span>
                </div>
              ) : payouts.length === 0 ? (
                <div className="text-center py-16 px-4 space-y-3">
                  <Wallet size={36} className="mx-auto text-[#0B5D45]" />
                  <h4 className="font-display text-xl text-[#171717]">No payouts yet</h4>
                  <p className="text-xs text-[#6B6B67] max-w-sm mx-auto">
                    After a stay is confirmed and settlement rules are met, your host earnings appear here. Held amounts are not yet ready to withdraw.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F8F7F4] border-b border-[#E7E5E0] text-xs uppercase tracking-wider text-[#6B6B67]">
                      <tr>
                        <th className="py-3.5 px-4 font-semibold">Ref / Property</th>
                        <th className="py-3.5 px-4 font-semibold">Stay Dates</th>
                        <th className="py-3.5 px-4 font-semibold">Net Payout</th>
                        <th className="py-3.5 px-4 font-semibold">Scheduled Date</th>
                        <th className="py-3.5 px-4 font-semibold">Payout Status</th>
                        <th className="py-3.5 px-4 font-semibold">Disbursement Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E5E0]">
                      {payouts.map((p) => (
                        <tr key={p.id} className="hover:bg-stone-50/50 transition-colors">
                          <td className="py-4 px-4">
                            <div className="font-semibold text-[#171717]">{p.bookingRef || p.bookingId.slice(0, 8)}</div>
                            <div className="text-xs text-[#6B6B67]">{p.propertyName || "Stay"}</div>
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap text-xs text-[#171717]">
                            {p.checkInDate} → {p.checkOutDate}
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap font-bold text-emerald-800">
                            {formatNaira(p.amount)}
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap text-xs text-[#6B6B67]">
                            {p.scheduledFor ? new Date(p.scheduledFor).toLocaleDateString() : "Immediate"}
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap">
                            {getPayoutStatusBadge(p.transferStatus === "FAILED" && p.status === "READY_FOR_PAYOUT" ? "FAILED" : p.status)}
                            {(p.status === "FAILED" || p.transferStatus === "FAILED") && p.transferFailureReason && (
                              <div className="text-[11px] text-rose-600 mt-1 max-w-xs truncate" title={p.transferFailureReason}>
                                {p.transferFailureReason}
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap text-xs text-[#6B6B67]">
                            {p.paystackTransferRef ? (
                              <span className="font-mono text-[11px] text-[#171717]">{p.paystackTransferRef}</span>
                            ) : p.disbursedAt ? (
                              <span>Paid on {new Date(p.disbursedAt).toLocaleDateString()}</span>
                            ) : p.status === "FAILED" ? (
                              <span className="text-rose-500 font-medium">Failed</span>
                            ) : (
                              <span className="text-stone-400 italic">Held for settlement</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
        </motion.div>

        {/* Modal: Edit Property Listing */}
        {showEditModal && editingProperty && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
            {/* Hidden file input for edit uploads */}
            <input
              ref={editFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleEditFileUpload}
            />
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 overflow-y-auto max-h-[90vh] shadow-2xl border border-[#E7E5E0] space-y-6">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-[#E7E5E0] pb-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-[#0B5D45] font-semibold">
                    Edit Listing
                  </span>
                  <h3 className="font-display text-2xl text-[#171717]">Update Property Details</h3>
                  <p className="text-xs text-[#8B8B86] mt-0.5">ID: {editingProperty.id.slice(0, 8)}&hellip;</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowEditModal(false); setEditingProperty(null); }}
                  className="text-gray-400 hover:text-gray-700 text-xl font-bold"
                >
                  &#x2715;
                </button>
              </div>

              <form onSubmit={handleUpdateProperty} className="space-y-6">

                {/* Section 1: Listing Details */}
                <div className="space-y-4">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0B5D45]">Listing Details</p>

                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      Property Title
                    </label>
                    <input
                      required
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="e.g. The Hibiscus Penthouse"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      Tagline <span className="normal-case font-normal text-[#8B8B86]">(catchy one-liner)</span>
                    </label>
                    <input
                      type="text"
                      value={editTagline}
                      onChange={(e) => setEditTagline(e.target.value)}
                      placeholder="e.g. Unwind above the city with panoramic views"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                        Property Type
                      </label>
                      <select
                        value={editPropertyType}
                        onChange={(e) => setEditPropertyType(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                      >
                        <option value="Serviced Apartment">Serviced Apartment</option>
                        <option value="Private Residence">Private Residence</option>
                        <option value="Penthouse">Penthouse</option>
                        <option value="Garden Villa">Garden Villa</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                        Space Type
                      </label>
                      <select
                        value={editSpaceType}
                        onChange={(e) => setEditSpaceType(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                      >
                        <option value="Entire place">Entire place</option>
                        <option value="Private room">Private room</option>
                        <option value="Shared room">Shared room</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Section 2: Location & Pricing */}
                <div className="space-y-4">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0B5D45]">Location &amp; Pricing</p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">City</label>
                      <select
                        value={editCity}
                        onChange={(e) => {
                          setEditCity(e.target.value);
                          setEditState(e.target.value === "Abuja" ? "FCT" : "Lagos State");
                        }}
                        className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                      >
                        <option value="Abuja">Abuja</option>
                        <option value="Lagos">Lagos</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">Neighborhood</label>
                      <input
                        required
                        type="text"
                        value={editNeighborhood}
                        onChange={(e) => setEditNeighborhood(e.target.value)}
                        placeholder="e.g. Maitama, Ikoyi, Wuse 2"
                        className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">Nightly Rate (&#8358;)</label>
                      <input
                        required
                        type="number"
                        min={1}
                        value={editPricePerNight}
                        onChange={(e) => setEditPricePerNight(Number(e.target.value))}
                        className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                      />
                      <div className="text-[11px] text-[#0B5D45] font-semibold mt-1">
                        You receive: {formatNaira(editPricePerNight)} &middot; Listed at {formatNaira(Math.round(editPricePerNight * 1.10))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 3: Capacity */}
                <div className="space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0B5D45]">Capacity</p>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { label: "Bedrooms", value: editBedrooms, set: setEditBedrooms, step: 1 },
                      { label: "Bathrooms", value: editBathrooms, set: setEditBathrooms, step: 0.5 },
                      { label: "Beds", value: editBeds, set: setEditBeds, step: 1 },
                      { label: "Max Guests", value: editMaxGuests, set: setEditMaxGuests, step: 1 },
                    ].map(({ label, value, set, step }) => (
                      <div key={label}>
                        <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-1">
                          {label}
                        </label>
                        <input
                          type="number"
                          min={1}
                          step={step}
                          value={value}
                          onChange={(e) => set(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-lg border border-[#E7E5E0] text-sm"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Section 4: Power & Infrastructure */}
                <div className="space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0B5D45]">Power &amp; Infrastructure</p>
                  <div>
                    <label className="block text-xs font-semibold text-[#6B6B67] uppercase mb-1">Power Setup</label>
                    <select
                      value={editPowerType}
                      onChange={(e) => setEditPowerType(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                    >
                      <option value="Solar + Inverter">Solar + Inverter (Continuous)</option>
                      <option value="Dual Silent Generator">Dual Silent Generator (Redundant)</option>
                      <option value="24/7 Dedicated Grid + Inverter">24/7 Dedicated Grid + Inverter</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6B6B67] uppercase mb-1">Power Description</label>
                    <textarea
                      rows={2}
                      value={editPowerDescription}
                      onChange={(e) => setEditPowerDescription(e.target.value)}
                      placeholder="e.g. 20kVA solar system with lithium battery backup — zero outages"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] resize-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6B6B67] uppercase mb-1">Internet Description</label>
                    <textarea
                      rows={2}
                      value={editInternetDescription}
                      onChange={(e) => setEditInternetDescription(e.target.value)}
                      placeholder="e.g. 200Mbps dedicated fiber with router in living room and bedroom"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] resize-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6B6B67] uppercase mb-1">Security Description</label>
                    <textarea
                      rows={2}
                      value={editSecurityDescription}
                      onChange={(e) => setEditSecurityDescription(e.target.value)}
                      placeholder="e.g. 24/7 gated estate with CCTV, security guard and intercom"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] resize-none"
                    />
                  </div>
                </div>

                {/* Section 5: Photos */}
                <div className="space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0B5D45]">Photos</p>
                  {/* Cover Image */}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-2">Cover Image</label>
                    <div className="flex items-center gap-3">
                      {editCoverImage && (
                        <img
                          src={editCoverImage}
                          alt="Cover preview"
                          className="w-24 h-16 object-cover rounded-lg border border-[#E7E5E0]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => triggerEditUpload("cover")}
                        disabled={editUploadingField === "cover"}
                        className="px-4 py-2 rounded-lg border border-dashed border-[#0B5D45] text-[#0B5D45] text-xs font-semibold hover:bg-[#EDF3F0] transition-colors disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {editUploadingField === "cover" ? (
                          <><Loader2 size={13} className="animate-spin" /> Uploading&hellip;</>
                        ) : (
                          editCoverImage ? "Replace Cover" : "Upload Cover"
                        )}
                      </button>
                    </div>
                  </div>
                  {/* Gallery Images */}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-2">Gallery Images</label>
                    <div className="flex flex-wrap gap-2">
                      {editImages.map((url, idx) => (
                        <div key={idx} className="relative group">
                          <img
                            src={url}
                            alt={`Gallery ${idx + 1}`}
                            className="w-24 h-16 object-cover rounded-lg border border-[#E7E5E0]"
                          />
                          <button
                            type="button"
                            onClick={() => setEditImages((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white rounded-full text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            &#x2715;
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => triggerEditUpload("gallery")}
                        disabled={editUploadingField === "gallery"}
                        className="w-24 h-16 rounded-lg border border-dashed border-[#0B5D45] text-[#0B5D45] text-xs font-semibold hover:bg-[#EDF3F0] transition-colors disabled:opacity-50 flex flex-col items-center justify-center gap-0.5"
                      >
                        {editUploadingField === "gallery" ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <>
                            <span className="text-lg leading-none">+</span>
                            <span className="text-[10px]">Add Photo</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Section 6: Description */}
                <div>
                  <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">Description</label>
                  <textarea
                    rows={4}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Describe the property — what makes it special, nearby landmarks, ideal for&hellip;"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] resize-none"
                  />
                </div>

                {/* Section 7: Amenities */}
                <div>
                  <label className="block text-xs font-semibold text-[#171717] uppercase mb-2">Amenities</label>
                  <div className="flex flex-wrap gap-2">
                    {AMENITY_OPTIONS.map((amenity) => {
                      const selected = editAmenities.includes(amenity);
                      return (
                        <button
                          key={amenity}
                          type="button"
                          onClick={() => toggleAmenity(amenity)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                            selected
                              ? "bg-[#0B5D45] text-white border-[#0B5D45]"
                              : "bg-white text-[#4B4B47] border-[#E7E5E0] hover:border-[#0B5D45]"
                          }`}
                        >
                          {selected ? "✓ " : ""}{amenity}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 8: Quarantined Access Details */}
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-3">
                  <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs uppercase tracking-wider">
                    <Lock size={14} />
                    <span>Quarantined Access Details (Guarded until Confirmed Payment)</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Exact Street Address
                      </label>
                      <input
                        required
                        type="text"
                        value={editExactAddress}
                        onChange={(e) => setEditExactAddress(e.target.value)}
                        placeholder="House number, Street name"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Unit / Flat Number
                      </label>
                      <input
                        type="text"
                        value={editUnitNumber}
                        onChange={(e) => setEditUnitNumber(e.target.value)}
                        placeholder="e.g. Apt 4B"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Gate Pass Code
                      </label>
                      <input
                        type="text"
                        value={editAccessGateCode}
                        onChange={(e) => setEditAccessGateCode(e.target.value)}
                        placeholder="e.g. GATE-771"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Contact Name
                      </label>
                      <input
                        type="text"
                        value={editContactName}
                        onChange={(e) => setEditContactName(e.target.value)}
                        placeholder="e.g. Amaka"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Host Phone (WhatsApp)
                      </label>
                      <input
                        required
                        type="tel"
                        value={editContactPhone}
                        onChange={(e) => setEditContactPhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                      Host Email
                    </label>
                    <input
                      required
                      type="email"
                      value={editContactEmail}
                      onChange={(e) => setEditContactEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                      Check-in Instructions
                    </label>
                    <textarea
                      rows={3}
                      value={editCheckInInstructions}
                      onChange={(e) => setEditCheckInInstructions(e.target.value)}
                      placeholder="e.g. Call 30 minutes before arrival. Guard will direct you to Flat 4B on the 3rd floor&hellip;"
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm resize-none"
                    />
                  </div>
                </div>

                {/* Footer */}
                <div className="pt-4 flex justify-end gap-3 border-t border-[#E7E5E0]">
                  <button
                    type="button"
                    onClick={() => { setShowEditModal(false); setEditingProperty(null); }}
                    className="px-5 py-2.5 border border-[#E7E5E0] rounded-xl text-sm font-medium hover:bg-stone-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isEditSubmitting}
                    className="px-6 py-2.5 bg-[#0B5D45] text-white rounded-xl text-sm font-medium hover:bg-[#084936] transition-colors flex items-center gap-2 disabled:opacity-60"
                  >
                    {isEditSubmitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Saving&hellip;</span>
                      </>
                    ) : (
                      <span>Save Changes</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Create Property Listing */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 overflow-y-auto max-h-[90vh] shadow-2xl border border-[#E7E5E0] space-y-6">
              <div className="flex items-center justify-between border-b border-[#E7E5E0] pb-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-[#0B5D45] font-semibold">
                    New Listing
                  </span>
                  <h3 className="font-display text-2xl text-[#171717]">Create Property Listing</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-gray-400 hover:text-gray-700 text-xl font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateProperty} className="space-y-4">
                {/* Title */}
                <div>
                  <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                    Property Title
                  </label>
                  <input
                    required
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. The Hibiscus Penthouse"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                  />
                </div>

                {/* Types */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      Property Type
                    </label>
                    <select
                      value={propertyType}
                      onChange={(e) => setPropertyType(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                    >
                      <option value="Serviced Apartment">Serviced Apartment</option>
                      <option value="Private Residence">Private Residence</option>
                      <option value="Penthouse">Penthouse</option>
                      <option value="Garden Villa">Garden Villa</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      Space Type
                    </label>
                    <select
                      value={spaceType}
                      onChange={(e) => setSpaceType(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                    >
                      <option value="Entire place">Entire place</option>
                      <option value="Private room">Private room</option>
                      <option value="Shared room">Shared room</option>
                    </select>
                  </div>
                </div>

                {/* Location */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      City
                    </label>
                    <select
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        setState(e.target.value === "Abuja" ? "FCT" : "Lagos State");
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                    >
                      <option value="Abuja">Abuja</option>
                      <option value="Lagos">Lagos</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      Neighborhood
                    </label>
                    <input
                      required
                      type="text"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      placeholder="e.g. Maitama, Ikoyi, Wuse 2"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                      Nightly Rate (NGN)
                    </label>
                    <input
                      required
                      type="number"
                      value={pricePerNight}
                      onChange={(e) => setPricePerNight(Number(e.target.value))}
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45]"
                    />
                    <div className="text-[11px] text-[#0B5D45] font-semibold mt-1">
                      Your host rate: {formatNaira(pricePerNight)} / night · Guest list price: {formatNaira(Math.round(pricePerNight * 1.10))} / night (includes platform markup). Confirmed stays pay your snapshotted host earnings — not a flat “100% of guest price.”
                    </div>
                  </div>
                </div>

                {/* Capacity */}
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-1">
                      Bedrooms
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={bedrooms}
                      onChange={(e) => setBedrooms(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-[#E7E5E0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-1">
                      Bathrooms
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      value={bathrooms}
                      onChange={(e) => setBathrooms(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-[#E7E5E0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-1">
                      Beds
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={beds}
                      onChange={(e) => setBeds(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-[#E7E5E0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B6B67] uppercase mb-1">
                      Max Guests
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={maxGuests}
                      onChange={(e) => setMaxGuests(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-[#E7E5E0] text-sm"
                    />
                  </div>
                </div>

                {/* Power infrastructure */}
                <div>
                  <label className="block text-xs font-semibold text-[#171717] uppercase mb-1">
                    Continuous Power Setup
                  </label>
                  <select
                    value={powerType}
                    onChange={(e) => setPowerType(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-sm focus:outline-none focus:border-[#0B5D45] bg-white"
                  >
                    <option value="Solar + Inverter">Solar + Inverter (Continuous)</option>
                    <option value="Dual Silent Generator">Dual Silent Generator (Redundant)</option>
                    <option value="24/7 Dedicated Grid + Inverter">24/7 Dedicated Grid + Inverter</option>
                  </select>
                </div>

                {/* Quarantined Private Details Section */}
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-3">
                  <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs uppercase tracking-wider">
                    <Lock size={14} />
                    <span>Quarantined Access Details (Guarded until Confirmed Payment)</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Exact Street Address
                      </label>
                      <input
                        required
                        type="text"
                        value={exactAddress}
                        onChange={(e) => setExactAddress(e.target.value)}
                        placeholder="House number, Street name"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Unit / Flat Number
                      </label>
                      <input
                        type="text"
                        value={unitNumber}
                        onChange={(e) => setUnitNumber(e.target.value)}
                        placeholder="e.g. Apt 4B"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Gate Pass Code
                      </label>
                      <input
                        type="text"
                        value={accessGateCode}
                        onChange={(e) => setAccessGateCode(e.target.value)}
                        placeholder="e.g. GATE-771"
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Host Phone (WhatsApp)
                      </label>
                      <input
                        required
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-900 uppercase mb-1">
                        Host Email
                      </label>
                      <input
                        required
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-5 py-2.5 border border-[#E7E5E0] rounded-xl text-sm font-medium hover:bg-stone-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-6 py-2.5 bg-[#0B5D45] text-white rounded-xl text-sm font-medium hover:bg-[#084936] transition-colors flex items-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save as Draft</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showDiscountsModal && selectedProperty && (
          <PropertyDiscountsPanel
            propertyId={selectedProperty.id}
            propertyTitle={selectedProperty.title}
            onClose={() => {
              setShowDiscountsModal(false)
            }}
          />
        )}

        {/* Availability Management Modal */}
        {showAvailabilityModal && selectedProperty && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto shadow-2xl space-y-6">
              <div className="flex items-start justify-between border-b border-[#E7E5E0] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-[#0B5D45] text-xs font-semibold uppercase tracking-wider mb-1">
                    <CalendarCheck size={14} />
                    <span>Listing Availability Manager</span>
                  </div>
                  <h2 className="font-display text-2xl text-[#171717]">{selectedProperty.title}</h2>
                  <p className="text-xs text-[#6B6B67] mt-0.5">
                    {selectedProperty.neighborhood}, {selectedProperty.city} · ID: {selectedProperty.id.slice(0, 8)}...
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAvailabilityModal(false)}
                  className="p-1 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
                >
                  <XCircle size={22} />
                </button>
              </div>

              {availabilityMessage && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#0B5D45] flex-shrink-0" />
                  <span>{availabilityMessage}</span>
                </div>
              )}

              {/* Form to block new dates */}
              <div className="p-5 rounded-2xl bg-[#F8F7F4] border border-[#E7E5E0] space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#171717] flex items-center gap-2">
                    <CalendarX size={16} className="text-amber-700" />
                    <span>Block Dates from Public Booking</span>
                  </h3>
                  <span className="text-[11px] text-[#6B6B67]">Host-initiated block</span>
                </div>
                <p className="text-xs text-[#6B6B67]">
                  Prevent guests from reserving your listing during renovations, private owner use, or off-season maintenance.
                </p>

                <form onSubmit={handleBlockDates} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#171717] uppercase mb-1">
                        Start Date
                      </label>
                      <input
                        required
                        type="date"
                        min={new Date().toISOString().split("T")[0]}
                        value={blockStart}
                        onChange={(e) => setBlockStart(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E7E5E0] bg-white text-xs font-medium focus:outline-none focus:border-[#0B5D45]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#171717] uppercase mb-1">
                        End Date
                      </label>
                      <input
                        required
                        type="date"
                        min={blockStart || new Date().toISOString().split("T")[0]}
                        value={blockEnd}
                        onChange={(e) => setBlockEnd(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E7E5E0] bg-white text-xs font-medium focus:outline-none focus:border-[#0B5D45]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isBlocking || !blockStart || !blockEnd}
                      className="px-4 py-2 bg-[#0B5D45] text-white text-xs font-semibold rounded-xl hover:bg-[#084936] disabled:opacity-50 transition-colors flex items-center gap-1.5"
                    >
                      {isBlocking ? (
                        <>
                          <Loader2 size={13} className="animate-spin" />
                          <span>Blocking...</span>
                        </>
                      ) : (
                        <>
                          <CalendarX size={13} />
                          <span>Block Selected Dates</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* Existing Blocks & Reservations */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[#171717] uppercase tracking-wider">
                  Active Restrictions & Reservations ({availabilityBlocks.length})
                </h3>

                {loadingAvailability ? (
                  <div className="py-8 flex justify-center items-center text-xs text-[#6B6B67]">
                    <Loader2 size={16} className="animate-spin mr-2 text-[#0B5D45]" />
                    <span>Loading calendar status...</span>
                  </div>
                ) : availabilityBlocks.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl border border-dashed border-[#E7E5E0] bg-stone-50">
                    <CheckCircle2 size={24} className="mx-auto text-[#0B5D45] mb-2" />
                    <p className="text-xs font-semibold text-[#171717]">100% Calendar Open</p>
                    <p className="text-[11px] text-[#6B6B67] mt-0.5">
                      No dates are blocked or reserved. This stay is currently open for search and bookings.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {availabilityBlocks.map((b) => {
                      const holdKind =
                        b.holdKind ||
                        (b.isConfirmedReservation ||
                        (b.type === "RESERVATION" &&
                          (b.booking?.status === "CONFIRMED" ||
                            b.booking?.status === "COMPLETED"))
                          ? "confirmed"
                          : b.type === "PAYMENT_HOLD" ||
                              b.booking?.status === "PAYMENT_PENDING"
                            ? "payment_hold"
                            : b.type === "REQUEST_HOLD" ||
                                b.booking?.status === "PENDING_HOST"
                              ? "request_hold"
                              : b.bookingId
                                ? "other"
                                : "manual");
                      const isConfirmed = holdKind === "confirmed";
                      const isTempHold =
                        holdKind === "payment_hold" || holdKind === "request_hold";
                      const isManual = holdKind === "manual";
                      const ref =
                        b.bookingReference ||
                        b.booking?.referenceCode ||
                        "";
                      return (
                        <div
                          key={b.id}
                          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs ${
                            isConfirmed
                              ? "bg-amber-50/60 border-amber-200 text-amber-900"
                              : isTempHold
                                ? "bg-sky-50/60 border-sky-200 text-sky-950"
                                : "bg-white border-[#E7E5E0] text-[#171717]"
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              {isConfirmed ? (
                                <span className="inline-flex items-center gap-1 font-bold text-amber-800 text-[11px] px-2 py-0.5 rounded-md bg-amber-100">
                                  <Lock size={10} />
                                  <span>CONFIRMED STAY {ref ? `(${ref})` : ""}</span>
                                </span>
                              ) : isTempHold ? (
                                <span className="inline-flex items-center gap-1 font-bold text-sky-900 text-[11px] px-2 py-0.5 rounded-md bg-sky-100">
                                  <Lock size={10} />
                                  <span>
                                    {holdKind === "payment_hold"
                                      ? "PAYMENT HOLD · NOT CONFIRMED"
                                      : "REQUEST HOLD"}
                                    {ref ? ` (${ref})` : ""}
                                  </span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-bold text-stone-700 text-[11px] px-2 py-0.5 rounded-md bg-stone-100">
                                  <CalendarX size={10} />
                                  <span>MANUAL BLOCK</span>
                                </span>
                              )}
                              <span className="font-semibold text-xs">
                                {b.startDate} → {b.endDate}
                              </span>
                            </div>
                            {isConfirmed ? (
                              <p className="text-[11px] text-amber-700">
                                Payment-confirmed stay. Dates are locked against manual changes.
                              </p>
                            ) : isTempHold ? (
                              <p className="text-[11px] text-sky-800">
                                Temporary hold — not confirmed until Paystack verify.
                              </p>
                            ) : (
                              <p className="text-[11px] text-[#6B6B67]">
                                Blocked by host. Dates are hidden from search.
                              </p>
                            )}
                          </div>

                          <div>
                            {isManual ? (
                              <button
                                type="button"
                                onClick={() => handleUnblockDates(b.id)}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold transition-colors"
                              >
                                Unblock
                              </button>
                            ) : (
                              <span className="text-[11px] text-amber-800/80 font-medium italic">
                                Authoritative
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAvailabilityModal(false)}
                  className="px-5 py-2.5 bg-stone-100 hover:bg-stone-200 text-[#171717] rounded-xl text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Remaining Steps Modal (Triggered by Verify Identity CTA) */}
        <AnimatePresence>
          {showRemainingStepsModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                transition={{ type: "spring", stiffness: 450, damping: 32 }}
                className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-[#E7E5E0] space-y-6"
              >
                <div className="flex items-start justify-between border-b border-[#E7E5E0] pb-4">
                  <div>
                    <span className="text-[11px] font-bold text-[#0B5D45] uppercase tracking-wider bg-[#EDF5F2] px-2.5 py-0.5 rounded-full border border-[#0B5D45]/15">
                      Host Verification
                    </span>
                    <h3 className="font-display text-2xl text-[#171717] mt-2">
                      Complete Your Host Profile
                    </h3>
                    <p className="text-xs text-[#6B6B67] mt-1">
                      Complete these stages to activate public bookings and publish listings.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRemainingStepsModal(false)}
                    className="p-1 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
                  >
                    <XCircle size={22} />
                  </button>
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#171717]">Application Progress</span>
                    <span className="text-[#0B5D45]">{onboardingStatus?.progressPct || 25}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E7E5E0] overflow-hidden">
                    <motion.div
                      className="h-full bg-[#0B5D45] rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${onboardingStatus?.progressPct || 25}%` }}
                      transition={{ type: "spring", stiffness: 350, damping: 30 }}
                    />
                  </div>
                </div>

                {/* Step Checklist */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B67]">
                    Verification Stages
                  </h4>
                  <div className="space-y-2">
                    {[
                      {
                        title: "Business & Host Category",
                        desc: "Owner, manager, or corporate entity",
                        done: (onboardingStatus?.step || 1) > 1,
                      },
                      {
                        title: "Residential Profile & Address",
                        desc: "Verified Nigerian contact details",
                        done: (onboardingStatus?.step || 1) > 2,
                      },
                      {
                        title: "Government ID & Biometric Liveness",
                        desc: "NIN/Passport with real-time facial check",
                        done: (onboardingStatus?.step || 1) > 3,
                      },
                      {
                        title: "Authority Documents & Payout Bank",
                        desc: "Ownership deed/contract and settlement account",
                        done: (onboardingStatus?.step || 1) > 4,
                      },
                    ].map((stepItem, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                          stepItem.done
                            ? "bg-[#EDF5F2] border-[#0B5D45]/20 text-[#0B5D45]"
                            : "bg-[#FAFAF8] border-[#E7E5E0] text-[#171717]"
                        }`}
                      >
                        <div>
                          <p className="font-semibold">{stepItem.title}</p>
                          <p className="text-[11px] text-[#6B6B67] mt-0.5">{stepItem.desc}</p>
                        </div>
                        {stepItem.done ? (
                          <CheckCircle2 size={18} className="text-[#0B5D45] shrink-0" />
                        ) : (
                          <span className="text-[11px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full shrink-0">
                            Pending
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Missing requirements pills if present */}
                {onboardingStatus?.missingRequirements && onboardingStatus.missingRequirements.length > 0 && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1 text-xs">
                    <span className="font-semibold text-amber-900 block">Specific items needed:</span>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {onboardingStatus.missingRequirements.map((req: string, idx: number) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-800 text-[11px] font-medium"
                        >
                          {req}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setShowRemainingStepsModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-[#E7E5E0] text-xs font-semibold text-[#6B6B67] hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <Link
                    href="/host/onboarding"
                    onClick={() => setShowRemainingStepsModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-[#0B5D45] hover:bg-[#084936] text-white text-xs font-semibold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Continue Verification</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ── Modal: Update Host Payout Bank Account (Real Paystack Resolution) ── */}
        {showEditBankModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 text-[#171717] shadow-2xl border border-[#E7E5E0]">
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E5E0]">
                <div className="flex items-center gap-2">
                  <Landmark size={20} className="text-[#0B5D45]" />
                  <h3 className="font-bold text-base text-[#171717]">
                    {onboardingStatus?.profile?.bankAccountNumber ? "Update Settlement Bank Account" : "Add Settlement Bank Account"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditBankModal(false)}
                  className="p-1.5 text-[#6B6B67] hover:text-[#171717] rounded-lg cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {bankErrorNotice && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2 animate-in fade-in">
                  <AlertCircle size={15} className="shrink-0 text-rose-600" />
                  <span>{bankErrorNotice}</span>
                </div>
              )}

              <form onSubmit={handleSavePayoutAccount} className="space-y-4">
                <BankAccountInput
                  initialBankName={onboardingStatus?.profile?.bankName}
                  initialBankCode={onboardingStatus?.profile?.bankCode}
                  initialAccountNumber={onboardingStatus?.profile?.bankAccountNumber}
                  initialAccountName={onboardingStatus?.profile?.bankAccountName}
                  showConfirmationStep={true}
                  onChange={(val) => setBankModalValue(val)}
                />

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-[#E7E5E0]">
                  <button
                    type="button"
                    onClick={() => setShowEditBankModal(false)}
                    className="px-4 py-2 border border-[#E7E5E0] rounded-xl text-xs font-semibold text-[#6B6B67] hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBank || !bankModalValue?.isResolved || !bankModalValue?.isConfirmed}
                    className="px-5 py-2.5 bg-[#0B5D45] hover:bg-[#084936] text-white text-xs font-semibold rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {savingBank ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        <span>Verifying &amp; Saving...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={14} />
                        <span>Save Verified Account</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
