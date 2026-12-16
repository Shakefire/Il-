"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  Building2,
  MapPin,
  Users,
  Bed,
  Bath,
  Check,
  Upload,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Plus,
  Minus,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import LocationAutocomplete, { SelectedLocation } from "@/components/LocationAutocomplete";
import StepMotion from "@/components/onboarding/StepMotion";
import { formatNaira } from "@/lib/utils";
import { api } from "@/lib/api";
import { getAuthHeaders, classifyAuthError } from "@/lib/auth-headers";
import { APARTMENT_TYPES, apartmentTypeDescription, apartmentTypeLabel } from "@/lib/apartment-types";
import { formatStructuredAddress, looksLikeCoordinates } from "@/lib/location-normalizer";

const PROPERTY_TYPE_OPTIONS = APARTMENT_TYPES;

const SPACE_TYPES = ["Entire place", "Private room", "Shared room"];

const AVAILABLE_AMENITIES = [
  "24/7 Solar + Inverter Power",
  "Dedicated Transformer",
  "High-Speed Fiber Internet",
  "Air Conditioning",
  "Gated Estate Security",
  "Uniformed Guards",
  "Smart Lock / Keyless Entry",
  "Swimming Pool",
  "Fully Equipped Kitchen",
  "Dedicated Workspace",
  "Washing Machine",
  "Free On-Premises Parking",
  "Daily Housekeeping",
  "Smart TV with Netflix",
  "Water Treatment Plant",
];

export default function BecomeAHostPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, refreshUser } = useAuth();

  const [step, setStep] = useState(0); // 0 = welcome, 1-7 = wizard steps
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedSlug, setSubmittedSlug] = useState<string | null>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [propertyType, setPropertyType] = useState("MINI_FLAT");
  const [spaceType, setSpaceType] = useState("Entire place");

  // Location State
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);
  const [exactAddress, setExactAddress] = useState("");
  const [unitNumber, setUnitNumber] = useState("");
  const [accessGateCode, setAccessGateCode] = useState("");
  const [checkInInstructions, setCheckInInstructions] = useState("");
  const [checkInTime, setCheckInTime] = useState("2:00 PM");
  const [checkOutTime, setCheckOutTime] = useState("11:00 AM");
  const [pendingUploads, setPendingUploads] = useState(0);
  const [failedUploads, setFailedUploads] = useState(0);

  // Space Details State
  const [bedrooms, setBedrooms] = useState(1);
  const [bathrooms, setBathrooms] = useState(1);
  const [beds, setBeds] = useState(1);
  const [maxGuests, setMaxGuests] = useState(2);

  // Amenities
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([
    "24/7 Solar + Inverter Power",
    "High-Speed Fiber Internet",
    "Air Conditioning",
    "Gated Estate Security",
  ]);

  // Photos (require genuine property photography rather than pre-filled stock images)
  const [images, setImages] = useState<string[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Pricing & Infrastructure
  const [pricePerNight, setPricePerNight] = useState(45000);
  const [powerType, setPowerType] = useState("Solar + Inverter with Generator Backup");
  const [powerDescription, setPowerDescription] = useState(
    "Continuous 24/7 power supply with automatic inverter switchover during grid cuts."
  );

  // Host verification barrier state
  const [checkingVerification, setCheckingVerification] = useState(true);
  const [hostProfile, setHostProfile] = useState<any>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push("/signup?next=/become-a-host");
      return;
    }

    if (isAuthenticated && user) {
      if (user.role === "admin") {
        setCheckingVerification(false);
        return;
      }

      api
        .getHostOnboardingStatus()
        .then((res) => {
          if (res) {
            setHostProfile({
              ...(res.profile || {}),
              isVerified: res.isVerified ?? res.profile?.isVerified,
              verificationStatus: res.verificationStatus ?? res.profile?.verificationStatus,
            });
          }
        })
        .catch((err) => {
          console.warn("Failed to check host verification status:", err);
        })
        .finally(() => {
          setCheckingVerification(false);
        });
    }
  }, [isLoading, isAuthenticated, user, router]);

  // Auto-save draft when moving between steps
  const saveDraft = async (): Promise<string | null> => {
    setIsSaving(true);
    setSaveError(null);

    const draftData = {
      title: title || "Untitled Listing",
      tagline: tagline || undefined,
      description: description || "Draft listing in progress.",
      propertyType,
      spaceType,
      city: selectedLocation?.city || "Abuja",
      neighborhood: selectedLocation?.neighborhood || "Central Area",
      state: selectedLocation?.state || "FCT",
      latitude: selectedLocation?.latitude || 9.0765,
      longitude: selectedLocation?.longitude || 7.3986,
      exactAddress: exactAddress || "To be confirmed",
      unitNumber: unitNumber.trim() || undefined,
      accessGateCode: accessGateCode || undefined,
      checkInInstructions: checkInInstructions || undefined,
      checkInTime,
      checkOutTime,
      thingsToKnow: {
        checkInAfter: checkInTime,
        checkOutBefore: checkOutTime,
      },
      bedrooms,
      bathrooms,
      beds,
      maxGuests,
      amenities: selectedAmenities,
      images,
      coverImage: images[0] || "/images/placeholder-property.jpg",
      hostBasePrice: pricePerNight,
      pricePerNight: Math.round(pricePerNight * 1.10),
      powerType,
      powerDescription,
    };

    try {
      if (!propertyId) {
        // Create initial draft — always send Bearer + cookie
        const res = await fetch("/api/host/properties", {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify(draftData),
        });
        const data = await res.json();
        if (!res.ok) {
          const classified = classifyAuthError(res.status, data.error || "Failed to save draft.");
          throw new Error(classified.message);
        }
        setPropertyId(data.id);
        await refreshUser(); // upgrades user role to host if needed
        return data.id;
      } else {
        // Update existing draft
        const res = await fetch(`/api/host/properties/${propertyId}`, {
          method: "PUT",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify(draftData),
        });
        const data = await res.json();
        if (!res.ok) {
          const classified = classifyAuthError(res.status, data.error || "Failed to update draft.");
          throw new Error(classified.message);
        }
        return propertyId;
      }
    } catch (err: any) {
      setSaveError(err.message || "Failed to save draft.");
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handleNextStep = async () => {
    await saveDraft();
    setStep((s) => s + 1);
  };

  const handlePrevStep = () => {
    setStep((s) => Math.max(0, s - 1));
  };

  const toggleAmenity = (name: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]
    );
  };

  const compressImageFile = async (file: File): Promise<string> => {
    if (!file.type.startsWith("image/") || file.type === "image/gif") {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });
    }

    const bitmap = await createImageBitmap(file);
    const maxEdge = 2400;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      throw new Error("Could not prepare image for upload");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.82);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setSaveError(null);
    const fileList = Array.from(files);
    e.target.value = "";

    // Non-blocking: enqueue uploads without freezing the form
    setPendingUploads((n) => n + fileList.length);
    setUploadingImage(true);

    void (async () => {
      for (const file of fileList) {
        try {
          if (file.size > 15 * 1024 * 1024) {
            setFailedUploads((n) => n + 1);
            setSaveError(
              `File size (${(file.size / (1024 * 1024)).toFixed(1)}MB) exceeds the 15MB limit.`
            );
            continue;
          }

          const base64Data = file.type.startsWith("video/")
            ? await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = () => reject(new Error("Failed to read video"));
                reader.readAsDataURL(file);
              })
            : await compressImageFile(file);

          const res = await fetch("/api/uploads", {
            method: "POST",
            headers: getAuthHeaders({ "Content-Type": "application/json" }),
            credentials: "include",
            body: JSON.stringify({
              image: base64Data,
              mimeType: file.type.startsWith("image/") ? "image/jpeg" : file.type,
              propertyId: propertyId || undefined,
              folder: "properties",
            }),
          });

          const data = await res.json();
          if (!res.ok) {
            const classified = classifyAuthError(res.status, data.error || "Upload failed.");
            throw new Error(classified.message);
          }

          if (data.url) {
            setImages((prev) => [...prev, data.url]);
          } else {
            setFailedUploads((n) => n + 1);
          }
        } catch (err: any) {
          setFailedUploads((n) => n + 1);
          setSaveError(err.message || "Failed to upload media.");
        } finally {
          setPendingUploads((n) => Math.max(0, n - 1));
        }
      }
      setUploadingImage(false);
    })();
  };

  const removeImage = async (idx: number) => {
    const targetUrl = images[idx];
    setImages((prev) => prev.filter((_, i) => i !== idx));

    try {
      if (targetUrl.includes("key=")) {
        const urlObj = new URL(targetUrl, window.location.origin);
        const storageKey = urlObj.searchParams.get("key");
        if (storageKey) {
          await fetch("/api/uploads", {
            method: "DELETE",
            headers: getAuthHeaders({ "Content-Type": "application/json" }),
            credentials: "include",
            body: JSON.stringify({
              storageKey,
              propertyId: propertyId || undefined,
            }),
          });
        }
      }
    } catch {
      // Non-blocking cleanup
    }
  };

  const handleSubmitForReview = async () => {
    setMissingFields([]);
    setSaveError(null);
    setIsSaving(true);

    try {
      const clientMissing: string[] = []
      if (!title.trim() || title.trim().length < 3 || title === "Untitled Listing") {
        clientMissing.push("Property title (at least 3 characters)")
      }
      if (!description.trim() || description.trim().length < 15) {
        clientMissing.push("Property description (at least 15 characters)")
      }
      if (!propertyType) {
        clientMissing.push("Property type")
      }
      if (!selectedLocation?.city || !selectedLocation?.neighborhood) {
        clientMissing.push("City and neighborhood location")
      }
      if (!selectedLocation?.latitude || !selectedLocation?.longitude) {
        clientMissing.push("Geographic coordinates")
      }
      if (!exactAddress.trim() || exactAddress.trim().length < 5 || looksLikeCoordinates(exactAddress)) {
        clientMissing.push("Exact private address (for confirmed guests)")
      }
      if (!unitNumber.trim()) {
        clientMissing.push("Unit / flat number (required for guest arrival)")
      }
      if (!checkInTime.trim()) {
        clientMissing.push("Check-in time")
      }
      if (!checkOutTime.trim()) {
        clientMissing.push("Check-out time")
      }
      if (!pricePerNight || pricePerNight <= 0) {
        clientMissing.push("Price per night (must be greater than ₦0)")
      }
      if (pendingUploads > 0) {
        clientMissing.push("All media uploads must finish before publishing")
      }
      if (images.length === 0) {
        clientMissing.push("At least one property photo")
      }
      if (clientMissing.length > 0) {
        setMissingFields(clientMissing)
        throw new Error("Please complete all required fields before publishing your listing.")
      }
      if (failedUploads > 0 && images.length === 0) {
        throw new Error("Required media uploads failed. Re-upload photos before publishing.");
      }

      const activeId = propertyId || (await saveDraft());
      if (!activeId) throw new Error("Please save property details first.");

      const res = await fetch(`/api/host/properties/${activeId}/submit`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.missingFields && Array.isArray(data.missingFields)) {
          setMissingFields(data.missingFields);
        }
        const classified = classifyAuthError(
          res.status,
          data.error || "Submission failed. Please complete all required sections."
        );
        throw new Error(classified.message);
      }

      setSubmittedSlug(data.property?.slug || null);
      setIsSubmitted(true);
      await refreshUser();
    } catch (err: any) {
      setSaveError(err.message || "Unable to submit property for review.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || !isAuthenticated || checkingVerification) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center ile-section-atmosphere">
        <div className="w-8 h-8 rounded-md border-2 border-[#0B5D45] border-t-transparent animate-spin" />
      </div>
    );
  }

  // Verification Gate for non-admin hosts (backend createProperty requires isVerified or APPROVED)
  const isApprovedHost =
    user?.role === "admin" ||
    Boolean(hostProfile?.isVerified) ||
    hostProfile?.verificationStatus === "APPROVED";

  if (!isApprovedHost) {
    const status = hostProfile?.verificationStatus || "NOT_STARTED";
    return (
      <div className="min-h-[80vh] flex items-center justify-center ile-section-atmosphere py-12 px-4 sm:px-6">
        <div className="max-w-lg w-full bg-white border border-[#E7E5E0] rounded-[10px] p-8 shadow-ile-xs space-y-6 text-center">
          <div className="w-16 h-16 rounded-[10px] bg-emerald-50 text-[#0B5D45] border border-emerald-200 flex items-center justify-center mx-auto">
            <Building2 size={32} />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-50 text-amber-800 text-xs font-semibold uppercase tracking-wider">
              Verification Required
            </span>
            <h2 className="text-2xl font-bold font-display text-[#171717]">
              {status === "UNDER_REVIEW"
                ? "Host Application Under Review"
                : status === "ACTION_REQUIRED"
                ? "Action Required on Your Application"
                : status === "REJECTED"
                ? "Application Not Approved"
                : status === "SUSPENDED"
                ? "Host Partner Account Suspended"
                : "Host Verification Required to List"}
            </h2>
            <p className="text-sm text-[#6B6B67] leading-relaxed">
              {status === "UNDER_REVIEW"
                ? "Your identity and property ownership documents are currently undergoing administrative review. Once approved, you will be able to create and publish listings immediately."
                : status === "ACTION_REQUIRED"
                ? hostProfile?.reviewFeedback || "The platform compliance team has requested revised or clearer documents before your account can list properties."
                : status === "REJECTED"
                ? hostProfile?.reviewFeedback || "Your host application was not approved. Please update your details and resubmit for review."
                : status === "SUSPENDED"
                ? "Your host partner account has been suspended by administration. Please contact support@ilestays.ng for assistance."
                : "To maintain quality standards and guest security across Nigeria, all property partners must complete identity verification and submit proof of ownership or management authority before listing."}
            </p>
          </div>

          <div className="pt-2 flex flex-col gap-3">
            {status === "UNDER_REVIEW" ? (
              <div className="flex flex-col gap-2.5">
                <Link
                  href="/host/dashboard"
                  className="w-full py-3 px-4 rounded-xl bg-[#0B5D45] text-white hover:bg-[#044E39] active:scale-[0.99] text-sm font-semibold transition-all shadow-xs text-center"
                >
                  Go to Host Dashboard
                </Link>
                <Link
                  href="/host/onboarding/status"
                  className="w-full py-2.5 px-4 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-white hover:bg-stone-50 active:scale-[0.99] text-stone-700 text-xs font-semibold transition-all text-center"
                >
                  View Application Status
                </Link>
              </div>
            ) : status === "SUSPENDED" ? (
              <a
                href="mailto:support@ilestays.ng"
                className="w-full py-3 px-4 rounded-xl bg-stone-900 text-white hover:bg-black active:scale-[0.99] text-sm font-semibold transition-all text-center"
              >
                Contact Support
              </a>
            ) : (
              <div className="flex flex-col gap-2.5">
                <Link
                  href="/host/onboarding"
                  className="w-full py-3 px-4 rounded-xl bg-[#0B5D45] text-white hover:bg-[#044E39] active:scale-[0.99] text-sm font-semibold transition-all shadow-xs text-center"
                >
                  {status === "ACTION_REQUIRED" || status === "REJECTED"
                    ? "Update Host Documents & Resubmit →"
                    : "Complete Host Onboarding →"}
                </Link>
                <Link
                  href="/host/dashboard"
                  className="w-full py-2.5 px-4 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-white hover:bg-stone-50 active:scale-[0.99] text-stone-700 text-xs font-semibold transition-all text-center"
                >
                  Go to Host Dashboard
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ─── Welcome / Get Started Screen (Step 0) ─────────────────────────────────
  if (step === 0) {
    return (
      <div className="min-h-screen ile-section-atmosphere py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto space-y-10">
          <div className="text-center space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#EDF3F0] text-[#0B5D45] text-xs font-semibold uppercase tracking-wider">
              <Sparkles size={14} />
              <span>Host Onboarding</span>
            </span>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold font-display text-[#171717] tracking-tight">
              List your property on Ilé.
            </h1>
            <p className="text-base sm:text-lg text-[#6B6B67] max-w-xl mx-auto leading-relaxed">
              Reach verified business professionals and leisure travelers looking for quality shortlets across Nigeria.
            </p>
          </div>

          {/* Benefits Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="bg-white border border-[#E7E5E0] rounded-[10px] p-6 shadow-ile-xs space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center font-bold">
                1
              </div>
              <h3 className="font-bold text-[#171717]">Curated Audience</h3>
              <p className="text-xs text-[#6B6B67] leading-relaxed">
                Connect with corporate travelers and international guests who value peaceful spaces.
              </p>
            </div>

            <div className="bg-white border border-[#E7E5E0] rounded-[10px] p-6 shadow-ile-xs space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center font-bold">
                2
              </div>
              <h3 className="font-bold text-[#171717]">Guaranteed Payouts</h3>
              <p className="text-xs text-[#6B6B67] leading-relaxed">
                Secure payouts via Paystack directly to your Nigerian bank account with full ledger tracking.
              </p>
            </div>

            <div className="bg-white border border-[#E7E5E0] rounded-[10px] p-6 shadow-ile-xs space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center font-bold">
                3
              </div>
              <h3 className="font-bold text-[#171717]">Location Privacy</h3>
              <p className="text-xs text-[#6B6B67] leading-relaxed">
                Your exact gate code and street address remain quarantined until reservation payment is verified.
              </p>
            </div>
          </div>

          <div className="text-center pt-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-[#0B5D45] text-white hover:bg-[#044E39] active:scale-[0.99] text-[15px] font-semibold transition-all shadow-ile-xs hover:shadow-lg"
            >
              <span>Get started</span>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Post-Submission Success Screen ─────────────────────────────────────────
  if (isSubmitted) {
    return (
      <div className="min-h-screen ile-section-atmosphere py-16 px-4 flex items-center justify-center">
        <div className="bg-white border border-[#E7E5E0] rounded-[10px] max-w-md w-full p-8 text-center space-y-5 shadow-ile-xs">
          <div className="w-16 h-16 rounded-md bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center mx-auto">
            <CheckCircle2 size={32} />
          </div>
          <h2 className="text-2xl font-bold font-display text-[#171717]">
            Listing Published Successfully!
          </h2>
          <p className="text-sm text-[#6B6B67] leading-relaxed">
            Your listing &ldquo;{title}&rdquo; is now live on Ilé! Travelers across Nigeria can now discover and book your residence.
          </p>
          <div className="pt-3 flex flex-col sm:flex-row gap-3">
            {submittedSlug && (
              <Link
                href={`/stay/${submittedSlug}`}
                className="flex-1 py-3 rounded-xl bg-[#0B5D45] text-white hover:bg-[#044E39] active:scale-[0.99] text-sm font-semibold transition-all shadow-ile-xs text-center block"
              >
                View Live Stay →
              </Link>
            )}
            <Link
              href="/host/dashboard"
              className={`flex-1 py-3 rounded-xl text-sm font-semibold transition-all text-center block ${
                submittedSlug
                  ? "border border-[#D1D5DB] hover:border-[#9CA3AF] bg-white text-stone-700 hover:bg-stone-50"
                  : "bg-[#0B5D45] text-white hover:bg-[#044E39] shadow-ile-xs"
              }`}
            >
              Go to Host Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ─── Multi-Step Wizard Flow (Steps 1 to 7) ───────────────────────────────────
  return (
    <div className="min-h-screen ile-section-atmosphere py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Progress Header */}
        <div className="bg-white border border-[#E7E5E0] rounded-[10px] p-5 shadow-ile-xs space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-[#8B8B86]">
            <span>STEP {step} OF 7</span>
            {isSaving ? (
              <span className="text-[#0B5D45] flex items-center gap-1">
                <Loader2 size={12} className="animate-spin" /> Saving draft...
              </span>
            ) : propertyId ? (
              <span className="text-emerald-700">Draft saved</span>
            ) : null}
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 bg-[#F0EFEB] rounded-md overflow-hidden">
            <div
              className="h-full bg-[#0B5D45] transition-all duration-300 rounded-md"
              style={{ width: `${(step / 7) * 100}%` }}
            />
          </div>
        </div>

        {/* Error Notification */}
        {saveError && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-3">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">{saveError}</p>
              {missingFields.length > 0 && (
                <ul className="list-disc list-inside text-xs space-y-0.5 text-red-600">
                  {missingFields.map((field) => (
                    <li key={field}>{field}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Step Contents */}
        <div className="bg-white border border-[#E7E5E0] rounded-[10px] p-6 sm:p-8 shadow-ile-xs space-y-6">
          <StepMotion key={step}>
          {/* ── STEP 1: Property Basics ── */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Property Basics</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Give your property a catchy headline and specify what category best represents it.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                    Property Title *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., The Cedar Loft in Wuse 2"
                    className="w-full px-4 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-[15px] outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                    Short Tagline
                  </label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="e.g., Sunlit terrace flat with fiber internet & 24/7 power"
                    className="w-full px-4 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-[15px] outline-none transition-all"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                      Apartment Type *
                    </label>
                    <select
                      value={propertyType}
                      onChange={(e) => setPropertyType(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 bg-white text-[15px] outline-none transition-all"
                      aria-label="Apartment type"
                    >
                      {PROPERTY_TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    {apartmentTypeDescription(propertyType) ? (
                      <p className="mt-1.5 text-xs text-[#6B6B67] leading-relaxed">
                        {apartmentTypeDescription(propertyType)}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                      Space Type *
                    </label>
                    <select
                      value={spaceType}
                      onChange={(e) => setSpaceType(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 bg-white text-[15px] outline-none transition-all"
                    >
                      {SPACE_TYPES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                    Description *
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the peaceful neighborhood, natural lighting, work environment, and general feel of the space..."
                    className="w-full px-4 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-[15px] outline-none transition-all"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 2: Real Location & Exact Address ── */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Location &amp; Address</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Search your landmark or neighborhood. The public listing will only display general neighborhood proximity.
                </p>
              </div>

              <div className="space-y-4">
                {/* Real Geocoding Search */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                    Neighborhood / Landmark Search * (OpenStreetMap)
                  </label>
                  <LocationAutocomplete
                    placeholder="e.g. Maitama, Wuse 2, Nicon Luxury, Lekki..."
                    initialValue={selectedLocation?.name || ""}
                    required
                    onSelect={(loc) => {
                      setSelectedLocation(loc)
                      const readable = formatStructuredAddress(loc)
                      if (!exactAddress.trim() || /^-?\d/.test(exactAddress.trim())) {
                        setExactAddress(readable)
                      }
                    }}
                  />
                  {selectedLocation && (
                    <div className="mt-2 p-3 bg-[#EDF3F0] rounded-xl text-xs text-[#0B5D45] flex items-center gap-2">
                      <CheckCircle2 size={16} className="shrink-0" />
                      <span>
                        Resolved:{" "}
                        <strong>{formatStructuredAddress(selectedLocation)}</strong>
                        {" · "}
                        coordinates stored separately for maps
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-[#F2F0EB] pt-3">
                  <h3 className="text-sm font-bold text-[#171717] mb-1">
                    Private Property Details (Quarantined)
                  </h3>
                  <p className="text-xs text-[#8B8B86] mb-3">
                    Only shared with confirmed guests after payment verification.
                  </p>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1">
                        Exact Street Address *
                      </label>
                      <input
                        type="text"
                        value={exactAddress}
                        onChange={(e) => setExactAddress(e.target.value)}
                        placeholder="e.g. Plot 412, Crescent Court, Off Ahmadu Bello Way"
                        required
                        aria-required="true"
                        className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1">
                          Unit / Flat Number *
                        </label>
                        <input
                          type="text"
                          value={unitNumber}
                          onChange={(e) => setUnitNumber(e.target.value)}
                          placeholder="e.g. Apt 3B"
                          required
                          aria-required="true"
                          className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1">
                          Estate Gate Code / Access Pass
                        </label>
                        <input
                          type="text"
                          value={accessGateCode}
                          onChange={(e) => setAccessGateCode(e.target.value)}
                          placeholder="e.g. GATE-7740"
                          className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1">
                          Check-in time *
                        </label>
                        <input
                          type="text"
                          value={checkInTime}
                          onChange={(e) => setCheckInTime(e.target.value)}
                          placeholder="e.g. 2:00 PM"
                          aria-label="Check-in time"
                          required
                          aria-required="true"
                          className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1">
                          Check-out time *
                        </label>
                        <input
                          type="text"
                          value={checkOutTime}
                          onChange={(e) => setCheckOutTime(e.target.value)}
                          placeholder="e.g. 11:00 AM"
                          aria-label="Check-out time"
                          required
                          aria-required="true"
                          className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1">
                        Arrival &amp; Check-In Instructions
                      </label>
                      <textarea
                        rows={2}
                        value={checkInInstructions}
                        onChange={(e) => setCheckInInstructions(e.target.value)}
                        placeholder="e.g. Show confirmation QR at estate gate. The building manager will hand over keys."
                        className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 3: Space Details ── */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Space Details</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Set the capacity and bedroom distribution for your guests.
                </p>
              </div>

              <div className="divide-y divide-[#F2F0EB]">
                {/* Max Guests */}
                <div className="py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-[#171717]">Maximum Guests</h3>
                    <p className="text-xs text-[#6B6B67]">Maximum guest count accommodated</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setMaxGuests((g) => Math.max(1, g - 1))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Minus size={15} />
                    </button>
                    <span className="w-6 text-center font-bold text-base">{maxGuests}</span>
                    <button
                      type="button"
                      onClick={() => setMaxGuests((g) => Math.min(20, g + 1))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                {/* Bedrooms */}
                <div className="py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-[#171717]">Bedrooms</h3>
                    <p className="text-xs text-[#6B6B67]">Number of private bedrooms</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setBedrooms((b) => Math.max(1, b - 1))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Minus size={15} />
                    </button>
                    <span className="w-6 text-center font-bold text-base">{bedrooms}</span>
                    <button
                      type="button"
                      onClick={() => setBedrooms((b) => Math.min(10, b + 1))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                {/* Beds */}
                <div className="py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-[#171717]">Beds</h3>
                    <p className="text-xs text-[#6B6B67]">Total beds available</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setBeds((b) => Math.max(1, b - 1))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Minus size={15} />
                    </button>
                    <span className="w-6 text-center font-bold text-base">{beds}</span>
                    <button
                      type="button"
                      onClick={() => setBeds((b) => Math.min(15, b + 1))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                {/* Bathrooms */}
                <div className="py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-[#171717]">Bathrooms</h3>
                    <p className="text-xs text-[#6B6B67]">Full and half bathrooms</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setBathrooms((b) => Math.max(1, b - 0.5))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Minus size={15} />
                    </button>
                    <span className="w-6 text-center font-bold text-base">{bathrooms}</span>
                    <button
                      type="button"
                      onClick={() => setBathrooms((b) => Math.min(10, b + 0.5))}
                      className="w-9 h-9 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-background flex items-center justify-center font-bold text-base hover:bg-neutral-100 active:scale-95 transition-all"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 4: Amenities ── */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Amenities</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Highlight features that travelers look for when booking long or short stays in Nigeria.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {AVAILABLE_AMENITIES.map((name) => {
                  const isSelected = selectedAmenities.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleAmenity(name)}
                      className={`text-left p-3.5 rounded-xl border transition-all flex items-center justify-between active:scale-[0.99] cursor-pointer ${
                        isSelected
                          ? "bg-[#EDF3F0] border-[#065F46] text-[#0B5D45] font-semibold"
                          : "bg-white border-[#D1D5DB] text-[#171717] hover:border-[#9CA3AF]"
                      }`}
                    >
                      <span className="text-xs sm:text-sm">{name}</span>
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors ${
                          isSelected
                            ? "bg-[#0B5D45] border-[#065F46] text-white"
                            : "border-[#D1D5DB]"
                        }`}
                      >
                        {isSelected && <Check size={12} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── STEP 5: Photos (Cloudflare R2) ── */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Photos</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Upload crisp photos of your rooms, natural lighting, and exterior. Stored securely on Cloudflare R2.
                </p>
              </div>

              {/* Upload Input */}
              <div className="border-2 border-dashed border-[#D1D5DB] hover:border-[#065F46] hover:bg-[#EDF3F0]/20 rounded-[10px] p-6 sm:p-8 text-center transition-all cursor-pointer">
                <input
                  type="file"
                  id="image-upload"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={uploadingImage}
                  className="hidden"
                />
                <label
                  htmlFor="image-upload"
                  className="cursor-pointer flex flex-col items-center justify-center space-y-2"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center">
                    {uploadingImage ? (
                      <Loader2 size={24} className="animate-spin" />
                    ) : (
                      <Upload size={24} />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#171717]">
                    {uploadingImage ? "Uploading to Cloudflare R2..." : "Click to upload an image"}
                  </p>
                  <p className="text-xs text-[#8B8B86]">PNG, JPG, WEBP up to 15MB</p>
                </label>
              </div>

              {/* Images Grid */}
              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {images.map((url, idx) => (
                    <div
                      key={url}
                      className="relative h-28 rounded-xl overflow-hidden bg-neutral-100 group border border-[#D1D5DB]"
                    >
                      <Image src={url} alt={`Listing ${idx + 1}`} fill className="object-cover" />
                      {idx === 0 && (
                        <span className="absolute bottom-2 left-2 bg-[#0B5D45] text-white text-[10px] font-bold px-2 py-0.5 rounded shadow">
                          Cover
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/60 text-white hover:bg-black active:scale-95 transition-all cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── STEP 6: Pricing & Power Infrastructure ── */}
          {step === 6 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Pricing &amp; Power</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Set your nightly rate in Nigerian Naira (₦) and declare your power system.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                    Your Nightly Rate (What You Earn) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-3.5 text-base font-bold text-[#6B6B67]">
                      ₦
                    </span>
                    <input
                      type="number"
                      step={1000}
                      min={5000}
                      value={pricePerNight}
                      onChange={(e) => setPricePerNight(Number(e.target.value))}
                      className="w-full pl-9 pr-4 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-lg font-bold outline-none transition-all"
                    />
                  </div>
                  <div className="mt-2 p-3 rounded-xl bg-[#EDF3F0] text-xs space-y-1">
                    <div className="flex justify-between font-medium text-[#171717]">
                      <span>Your Net Payout:</span>
                      <span className="font-bold text-[#0B5D45] text-sm">
                        {formatNaira(pricePerNight)} / night (100%)
                      </span>
                    </div>
                    <div className="flex justify-between font-medium text-[#171717]">
                      <span>Guest Listing Price:</span>
                      <span className="font-semibold text-primary text-xs">
                        {formatNaira(Math.round(pricePerNight * 1.10))} / night
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B6B67]">
                      You receive 100% of your requested rate ({formatNaira(pricePerNight)}/night) for every booked night. Standard platform distribution is automatically added to determine the guest rate.
                    </p>
                  </div>
                </div>

                <div className="border-t border-[#F2F0EB] pt-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#171717]">
                    Power Guarantee (Crucial for Nigeria)
                  </h3>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                      Power Setup *
                    </label>
                    <select
                      value={powerType}
                      onChange={(e) => setPowerType(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 bg-white text-[15px] outline-none transition-all"
                    >
                      <option value="Solar + Inverter with Generator Backup">
                        Solar + Inverter with Generator Backup (24/7)
                      </option>
                      <option value="Dedicated Soundproof Generator">
                        Dedicated Soundproof Generator (Continuous)
                      </option>
                      <option value="Inverter + Grid Hybrid">Inverter + Grid Hybrid</option>
                      <option value="Estate Central Power Grid">Estate Central Power Grid</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B67] mb-1.5">
                      Power Details
                    </label>
                    <textarea
                      rows={2}
                      value={powerDescription}
                      onChange={(e) => setPowerDescription(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15 text-sm outline-none transition-all"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 7: Review & Submit ── */}
          {step === 7 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-[#171717]">Review &amp; Submit</h2>
                <p className="text-sm text-[#6B6B67] mt-0.5">
                  Confirm your listing details before publishing directly to the Ilé marketplace.
                </p>
              </div>

              <div className="bg-[#FAF9F6] border border-[#E7E5E0] rounded-xl p-5 space-y-4 text-sm divide-y divide-[#E7E5E0]">
                <div className="space-y-1">
                  <span className="text-xs uppercase font-semibold text-[#8B8B86]">Title &amp; Type</span>
                  <p className="text-base font-bold text-[#171717]">{title || "Untitled Property"}</p>
                  <p className="text-xs text-[#6B6B67]">
                    {apartmentTypeLabel(propertyType)} · {spaceType} · {maxGuests} guests
                  </p>
                </div>

                <div className="pt-3 space-y-1">
                  <span className="text-xs uppercase font-semibold text-[#8B8B86]">Location</span>
                  <p className="font-semibold text-[#171717]">
                    {selectedLocation
                      ? formatStructuredAddress(selectedLocation)
                      : "No location selected yet"}
                  </p>
                  <p className="text-xs text-[#6B6B67]">
                    Private address: {exactAddress || "Not entered"}
                  </p>
                </div>

                <div className="pt-3 space-y-1">
                  <span className="text-xs uppercase font-semibold text-[#8B8B86]">Pricing &amp; Payout</span>
                  <p className="text-base font-bold text-[#0B5D45]">
                    {formatNaira(Math.round(pricePerNight * 1.10))} / night <span className="text-xs font-normal text-[#6B6B67]">(Guest Rate)</span>
                  </p>
                  <p className="text-xs text-[#6B6B67]">
                    You receive: <strong className="text-[#0B5D45]">{formatNaira(pricePerNight)} / night</strong> (100% net payout)
                  </p>
                </div>

                <div className="pt-3 space-y-1">
                  <span className="text-xs uppercase font-semibold text-[#8B8B86]">Photos &amp; Amenities</span>
                  <p className="text-xs text-[#6B6B67]">
                    {images.length} photos uploaded · {selectedAmenities.length} amenities selected
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#EDF3F0] text-xs text-[#0B5D45] flex items-start gap-2.5">
                <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  As a verified host partner, submitting this listing publishes it directly to <strong>PUBLISHED</strong> and makes it live in search results immediately without routine admin review. Ensure your listing complies with the{" "}
                  <Link href="/legal/host-policy" className="underline underline-offset-2 font-semibold">
                    Host Policy
                  </Link>{" "}
                  and{" "}
                  <Link href="/legal/terms" className="underline underline-offset-2 font-semibold">
                    Terms of Service
                  </Link>
                  .
                </p>
              </div>
            </div>
          )}
          </StepMotion>
        </div>

        {/* Wizard Footer Controls */}
        <div className="flex items-center justify-between pt-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={handlePrevStep}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-white text-sm font-semibold text-[#171717] hover:bg-neutral-50 active:scale-[0.99] transition-all cursor-pointer"
            >
              <ChevronLeft size={16} />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={saveDraft}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl border border-[#D1D5DB] hover:border-[#9CA3AF] bg-white text-sm font-semibold text-[#6B6B67] hover:text-[#171717] active:scale-[0.99] transition-all cursor-pointer"
            >
              {isSaving ? "Saving..." : "Save Draft"}
            </button>

            {step < 7 ? (
              <button
                type="button"
                onClick={handleNextStep}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[#0B5D45] text-white hover:bg-[#044E39] active:scale-[0.99] text-sm font-semibold transition-all shadow-ile-xs cursor-pointer"
              >
                <span>Continue</span>
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitForReview}
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B5D45] text-white hover:bg-[#044E39] active:scale-[0.99] text-sm font-semibold transition-all shadow-ile-xs cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>Submit for Review</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
