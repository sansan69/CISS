"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

import { useAppAuth } from "@/context/auth-context";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { authorizedFetch } from "@/lib/api-client";
import { APP_MODE, REGION_CODE, REGION_NAME } from "@/lib/runtime-config";
import type { RegionRecord, RegionValidationChecks } from "@/types/region";
import {
  WarningCircle as AlertCircle,
  Warning as AlertTriangle,
  CheckCircle as CheckCircle2,
  ArrowSquareOut as ExternalLink,
  Database,
  Globe,
  Key as KeyRound,
  Link as Link2,
  SpinnerGap as Loader2,
  Play,
  Plus,
  ArrowClockwise as RefreshCw,
  Rocket,
  FloppyDisk as Save,
  ShieldCheck,
} from "@phosphor-icons/react";

type RegionFormState = {
  regionCode: string;
  regionName: string;
  firebaseProjectId: string;
  firebaseApiKey: string;
  firebaseWebAppId: string;
  storageBucket: string;
  authDomain: string;
  messagingSenderId: string;
  measurementId: string;
  regionAdminEmail: string;
  serviceAccountJson: string;
  googleServicesJson: string;
  allowedDomains: string;
  androidAppId: string;
  androidApiKey: string;
  androidPackageName: string;
};

const emptyCreateForm: RegionFormState = {
  regionCode: "",
  regionName: "",
  firebaseProjectId: "",
  firebaseApiKey: "",
  firebaseWebAppId: "",
  storageBucket: "",
  authDomain: "",
  messagingSenderId: "",
  measurementId: "",
  regionAdminEmail: "",
  serviceAccountJson: "",
  googleServicesJson: "",
  allowedDomains: "",
  androidAppId: "",
  androidApiKey: "",
  androidPackageName: "",
};

const emptyAdminForm = {
  adminEmail: "",
  adminPassword: "",
  adminDisplayName: "",
};

type GuidedSetupStep = {
  label: string;
  description: string;
  href?: string;
  done: boolean;
};

function checklistItems(region?: RegionRecord | null) {
  const checklist = region?.onboardingChecklist;
  return [
    { label: "Metadata saved", done: checklist?.metadataSaved ?? false },
    { label: "Firebase validated", done: checklist?.firebaseValidated ?? false },
    { label: "Defaults seeded", done: checklist?.defaultsSeeded ?? false },
    { label: "Region admin created", done: checklist?.regionAdminCreated ?? false },
    { label: "Rules deployed", done: checklist?.rulesDeployed ?? false },
    { label: "Indexes deployed", done: checklist?.indexesDeployed ?? false },
    { label: "Storage bucket verified", done: checklist?.storageBucketVerified ?? false },
    { label: "Hosting (legacy Vercel)", done: checklist?.vercelConfigured ?? false },
  ];
}

function regionToForm(region: RegionRecord | null): RegionFormState {
  if (!region) return emptyCreateForm;
  return {
    regionCode: region.regionCode ?? "",
    regionName: region.regionName ?? "",
    firebaseProjectId: region.firebaseProjectId ?? "",
    firebaseApiKey: region.firebaseApiKey ?? "",
    firebaseWebAppId: region.firebaseWebAppId ?? "",
    storageBucket: region.storageBucket ?? "",
    authDomain: region.authDomain ?? "",
    messagingSenderId: region.messagingSenderId ?? "",
    measurementId: region.measurementId ?? "",
    regionAdminEmail: region.regionAdminEmail ?? "",
    // Secrets are never read back from the server.
    serviceAccountJson: "",
    googleServicesJson: "",
    allowedDomains: (region.allowedDomains ?? []).join("\n"),
    androidAppId: region.androidAppId ?? "",
    androidApiKey: region.androidApiKey ?? "",
    androidPackageName: region.androidPackageName ?? "",
  };
}

function getFirebaseConsoleLinks(projectId?: string | null) {
  if (!projectId) return null;

  const base = `https://console.firebase.google.com/project/${projectId}`;
  return {
    overview: `${base}/overview`,
    firestore: `${base}/firestore`,
    auth: `${base}/authentication`,
    storage: `${base}/storage`,
    projectSettings: `${base}/settings/general`,
  };
}

function getValidationChecks(region?: RegionRecord | null): RegionValidationChecks {
  return {
    projectIdMatches: region?.validationSummary?.checks?.projectIdMatches ?? false,
    firestoreReachable: region?.validationSummary?.checks?.firestoreReachable ?? false,
    authReachable: region?.validationSummary?.checks?.authReachable ?? false,
    storageReachable: region?.validationSummary?.checks?.storageReachable ?? false,
  };
}

function getGuidedSetupSteps(region?: RegionRecord | null): GuidedSetupStep[] {
  const links = getFirebaseConsoleLinks(region?.firebaseProjectId);
  const checks = getValidationChecks(region);

  return [
    {
      label: "Create Firestore database",
      description: "Open Firestore Database in Firebase Console and create the default database for this region.",
      href: links?.firestore,
      done: checks.firestoreReachable,
    },
    {
      label: "Enable Authentication",
      description: "Open Authentication, click Get started, then enable Email/Password sign-in.",
      href: links?.auth,
      done: checks.authReachable,
    },
    {
      label: "Create Storage bucket",
      description: "Open Storage and finish the default bucket setup before validating uploads.",
      href: links?.storage,
      done: checks.storageReachable,
    },
  ];
}

export default function RegionOnboardingPage() {
  const { isSuperAdmin } = useAppAuth();
  const { toast } = useToast();

  const [regions, setRegions] = useState<RegionRecord[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<string>("");
  const [selectedRegion, setSelectedRegion] = useState<RegionRecord | null>(null);
  const [form, setForm] = useState<RegionFormState>(emptyCreateForm);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState<RegionFormState>(emptyCreateForm);
  const [serviceAccountPayload, setServiceAccountPayload] = useState("");
  const [serviceAccountFileName, setServiceAccountFileName] = useState("");
  const [adminForm, setAdminForm] = useState(emptyAdminForm);
  const [validationMessages, setValidationMessages] = useState<string[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false);
  const [isAutomating, setIsAutomating] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [isSettingUpDatabase, setIsSettingUpDatabase] = useState(false);
  const [databaseSetupResult, setDatabaseSetupResult] = useState<any>(null);
  const [isAddingDomain, setIsAddingDomain] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [automationJob, setAutomationJob] = useState<any>(null);
  const [automationError, setAutomationError] = useState<string | null>(null);
  const [readinessResult, setReadinessResult] = useState<any>(null);
  const [showDomainDialog, setShowDomainDialog] = useState(false);
  const [domainInput, setDomainInput] = useState("");
  const [domainResult, setDomainResult] = useState<any>(null);
  const [handoffPanel, setHandoffPanel] = useState<any>(null);

  const loadRegions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await authorizedFetch("/api/super-admin/regions");
      const data = await res.json();
      const list = (data.regions ?? []) as RegionRecord[];
      setRegions(list);
      setSelectedRegionId((current) => current || list[0]?.id || "");
    } catch {
      toast({
        title: "Could not load regions",
        description: "The onboarding control plane is not reachable right now.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (isSuperAdmin) {
      void loadRegions();
    }
  }, [isSuperAdmin, loadRegions]);

  useEffect(() => {
    const nextRegion =
      regions.find((region) => region.id === selectedRegionId || region.regionCode === selectedRegionId) ||
      null;
    setSelectedRegion(nextRegion);
    setForm(regionToForm(nextRegion));
    setAdminForm((current) => ({
      ...current,
      adminEmail: nextRegion?.regionAdminEmail ?? current.adminEmail,
    }));
    setValidationMessages(nextRegion?.validationSummary?.messages ?? []);
    setServiceAccountPayload("");
    setServiceAccountFileName("");
  }, [regions, selectedRegionId]);

  const selectedChecklist = useMemo(() => checklistItems(selectedRegion), [selectedRegion]);
  const firebaseConsoleLinks = useMemo(
    () => getFirebaseConsoleLinks(selectedRegion?.firebaseProjectId),
    [selectedRegion?.firebaseProjectId],
  );
  const guidedSetupSteps = useMemo(
    () => getGuidedSetupSteps(selectedRegion),
    [selectedRegion],
  );

  const refreshSelectedRegion = useCallback(async () => {
    if (!selectedRegionId) return;
    const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegionId}`);
    const data = await res.json();
    const nextRegion = data.region as RegionRecord;
    setRegions((current) => {
      const filtered = current.filter((region) => region.id !== selectedRegionId);
      return [nextRegion, ...filtered].sort((a, b) => a.regionCode.localeCompare(b.regionCode));
    });
  }, [selectedRegionId]);

  const handleCreateRegion = async () => {
    if (!createForm.regionCode || !createForm.regionName || !createForm.firebaseProjectId) {
      toast({
        title: "Missing details",
        description: "Region code, region name, and Firebase project ID are required.",
        variant: "destructive",
      });
      return;
    }
    if (createForm.serviceAccountJson.trim() && !createForm.storageBucket.trim()) {
      toast({
        title: "Storage bucket required",
        description:
          "A BYO Firebase enrolment needs the Storage bucket so documents and training uploads work.",
        variant: "destructive",
      });
      return;
    }

    setIsCreating(true);
    try {
      const res = await authorizedFetch("/api/super-admin/regions", {
        method: "POST",
        body: JSON.stringify({
          ...createForm,
          serviceAccountJson: createForm.serviceAccountJson.trim() || undefined,
          googleServicesJson: createForm.googleServicesJson.trim() || undefined,
          allowedDomains: createForm.allowedDomains
            .split(/[,\n]/)
            .map((domain) => domain.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 422 && data?.id) {
          // The region record is saved but Firebase validation failed. Do not
          // leave the operator retrying Create (that would 409); select the
          // saved region so they can use the validation action instead.
          await loadRegions();
          setSelectedRegionId(data.id);
          setCreateDialogOpen(false);
          setCreateForm(emptyCreateForm);
          toast({
            title: "Region saved — validation failed",
            description:
              data.error ||
              "Open the region and retry Firebase validation after fixing the credentials.",
            variant: "destructive",
          });
          return;
        }
        throw new Error(data.error || "Could not create region.");
      }

      toast({
        title: "Region created",
        description: `${createForm.regionName} is ready for Firebase validation.`,
      });
      setCreateDialogOpen(false);
      setCreateForm(emptyCreateForm);
      await loadRegions();
      setSelectedRegionId(data.id);
    } catch (error: any) {
      toast({
        title: "Create failed",
        description: error?.message || "Could not create the region record.",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveMetadata = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) {
      toast({
        title: "Kerala runtime is read-only here",
        description: "The current Kerala region is shown for reference. Create new region records for onboarding other regions.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}`, {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed.");

      toast({
        title: "Metadata saved",
        description: "Region connection details have been updated.",
      });
      await refreshSelectedRegion();
    } catch (error: any) {
      toast({
        title: "Save failed",
        description: error?.message || "Could not update the region metadata.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const buildSecretPayload = () => {
    const trimmed = serviceAccountPayload.trim();
    if (!trimmed) {
      throw new Error("Paste the region service account JSON or Base64 payload first.");
    }

    const looksLikeJson = trimmed.startsWith("{");
    return looksLikeJson
      ? { serviceAccountJson: trimmed }
      : { serviceAccountBase64: trimmed };
  };

  const handleServiceAccountFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      setServiceAccountPayload(text);
      setServiceAccountFileName(file.name);
      toast({
        title: "Service account loaded",
        description: `${file.name} is ready for validation in this browser session.`,
      });
    } catch {
      toast({
        title: "Could not read file",
        description: "Please choose a valid JSON service-account file or paste the credentials manually.",
        variant: "destructive",
      });
    } finally {
      event.target.value = "";
    }
  };

  const handleValidateRegion = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsValidating(true);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/validate`, {
        method: "POST",
        body: JSON.stringify(buildSecretPayload()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Validation failed.");

      setValidationMessages(data.messages ?? []);
      toast({
        title: data.success ? "Firebase validated" : "Validation completed with issues",
        description: data.success
          ? "Firestore, Auth, and Storage are reachable for this region."
          : "Check the validation results before seeding this region.",
        variant: data.success ? "default" : "destructive",
      });
      await refreshSelectedRegion();
    } catch (error: any) {
      toast({
        title: "Validation failed",
        description: error?.message || "Could not validate the region Firebase backend.",
        variant: "destructive",
      });
    } finally {
      setIsValidating(false);
    }
  };

  const handleSeedRegion = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsSeeding(true);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/seed`, {
        method: "POST",
        body: JSON.stringify(buildSecretPayload()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Seed failed.");

      toast({
        title: "Region prepared",
        description: `Seeded ${data.seededDocs?.length ?? 0} backend defaults for ${selectedRegion.regionName}.`,
      });
      await refreshSelectedRegion();
    } catch (error: any) {
      toast({
        title: "Seeding failed",
        description: error?.message || "Could not seed the region backend.",
        variant: "destructive",
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleCreateAdmin = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    if (!adminForm.adminEmail || !adminForm.adminPassword) {
      toast({
        title: "Missing admin details",
        description: "Admin email and password are required.",
        variant: "destructive",
      });
      return;
    }

    setIsCreatingAdmin(true);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/create-admin`, {
        method: "POST",
        body: JSON.stringify({
          ...buildSecretPayload(),
          adminEmail: adminForm.adminEmail,
          adminPassword: adminForm.adminPassword,
          adminDisplayName: adminForm.adminDisplayName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create region admin.");

      toast({
        title: data.created ? "Region admin created" : "Region admin claims updated",
        description: `${adminForm.adminEmail} can now sign into the regional app.`,
      });
      await refreshSelectedRegion();
    } catch (error: any) {
      toast({
        title: "Admin setup failed",
        description: error?.message || "Could not create the region admin account.",
        variant: "destructive",
      });
    } finally {
      setIsCreatingAdmin(false);
    }
  };

  const handleAutomate = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsAutomating(true);
    setAutomationJob(null);
    setAutomationError(null);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/automate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Automation failed to start.");
      setAutomationJob(data.job);
      toast({ title: "Automation started", description: "Job running in the background." });
    } catch (error: any) {
      setAutomationError(error?.message || "Automation failed.");
      toast({ title: "Automation Error", description: error?.message, variant: "destructive" });
    } finally {
      setIsAutomating(false);
    }
  };

  const handlePollAutomation = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsPolling(true);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/automate`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to poll status.");
      setAutomationJob(data.job);
      toast({ title: "Status updated" });
    } catch (error: any) {
      toast({ title: "Poll failed", description: error?.message, variant: "destructive" });
    } finally {
      setIsPolling(false);
    }
  };

  const handleCheckReadiness = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsChecking(true);
    setReadinessResult(null);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/check`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Readiness check failed.");
      setReadinessResult(data.summary);
      toast({ title: data.summary.healthy ? "Region is healthy" : "Issues found", description: data.summary.healthy ? "All checks passed." : "Some checks failed." });
    } catch (error: any) {
      toast({ title: "Check failed", description: error?.message, variant: "destructive" });
    } finally {
      setIsChecking(false);
    }
  };

  const handleProvisionVercel = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsProvisioning(true);
    setAutomationError(null);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/provision-vercel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Vercel provisioning failed.");
      toast({ title: "Vercel provisioned", description: `Project: ${data.project?.name}` });
      await refreshSelectedRegion();
      if (data.project?.productionUrl) {
        setHandoffPanel({
          url: data.project.productionUrl,
          email: adminForm.adminEmail || selectedRegion.regionAdminEmail || "",
          resetLink: `${data.project.productionUrl}/admin-login`,
        });
      }
    } catch (error: any) {
      setAutomationError(error?.message || "Vercel provisioning failed.");
      toast({ title: "Vercel Error", description: error?.message, variant: "destructive" });
    } finally {
      setIsProvisioning(false);
    }
  };

  const handleDatabaseSetup = async () => {
    if (!selectedRegion || selectedRegion.isSynthetic) return;
    setIsSettingUpDatabase(true);
    setDatabaseSetupResult(null);
    setAutomationError(null);
    try {
      const res = await authorizedFetch(
        `/api/super-admin/regions/${selectedRegion.id}/database-setup`,
        { method: "POST" },
      );
      const data = await res.json();
      setDatabaseSetupResult(data);
      if (!res.ok) {
        throw new Error(
          data.error ||
            `Database setup incomplete${data.failedStep ? ` at ${data.failedStep}` : ""}.`,
        );
      }
      toast({
        title: "Database setup complete",
        description: "Firestore rules, Storage rules, indexes and the bucket were applied.",
      });
      await refreshSelectedRegion();
    } catch (error: any) {
      setAutomationError(error?.message || "Database setup failed.");
      toast({ title: "Database setup", description: error?.message, variant: "destructive" });
    } finally {
      setIsSettingUpDatabase(false);
    }
  };

  const handleAddDomain = async () => {
    setShowDomainDialog(!showDomainDialog);
    setDomainResult(null);
    setDomainInput("");
  };

  const handleConfirmDomain = async () => {
    const domains = domainInput
      .split(/[,\n]/)
      .map((domain) => domain.trim())
      .filter(Boolean);
    if (!selectedRegion || selectedRegion.isSynthetic || domains.length === 0) return;
    setIsAddingDomain(true);
    try {
      const res = await authorizedFetch(`/api/super-admin/regions/${selectedRegion.id}/domain`, {
        method: "POST",
        body: JSON.stringify({ domains }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add domain.");
      setDomainResult(data);
      toast({
        title: "Domain added",
        description:
          data.dnsInstructions?.join(" ") ||
          data.dnsInstruction ||
          "DNS record instructions are shown below.",
      });
      await refreshSelectedRegion();
    } catch (error: any) {
      toast({ title: "Domain error", description: error?.message, variant: "destructive" });
    } finally {
      setIsAddingDomain(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Region Onboarding" backHref="/settings" />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>Super admin access is required to onboard new regions.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Region Onboarding"
        description="Kerala stays on the current backend. Use this wizard to connect a separate Firebase backend for each new region without touching Kerala data."
        actions={
          <Button onClick={() => setCreateDialogOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Region
          </Button>
        }
      />

      <Card className="border-brand-blue/20 bg-brand-blue-pale/30">
        <CardContent className="flex flex-col gap-2 py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-foreground">
              Current runtime: {APP_MODE === "control-plane" ? "HQ Control Plane" : "Regional Runtime"}
            </p>
            <p className="text-muted-foreground">
              This deployment currently identifies itself as <span className="font-medium text-foreground">{REGION_NAME} ({REGION_CODE})</span>.
            </p>
          </div>
          <Badge variant="secondary" className="w-fit">
            Kerala stays on the existing `ciss-workforce` backend
          </Badge>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Regions</CardTitle>
            <CardDescription>HQ-managed region records and onboarding progress</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <>
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </>
            ) : regions.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No region records yet.
              </div>
            ) : (
              regions.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => setSelectedRegionId(region.id)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    selectedRegionId === region.id
                      ? "border-brand-blue bg-brand-blue-pale/30"
                      : "border-border hover:border-brand-blue/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                  <div>
                      <p className="font-semibold text-sm">
                        {region.regionName} ({region.regionCode})
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {region.firebaseProjectId || "Project ID pending"}
                      </p>
                      {region.vercelProductionUrl ? (
                        <p className="mt-1 text-xs text-brand-blue truncate">
                          {region.vercelProductionUrl}
                        </p>
                      ) : null}
                    </div>
                    <Badge variant={region.status === "ready" || region.status === "live" ? "default" : "secondary"}>
                      {region.status}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {checklistItems(region).map((item) => (
                      <Badge key={item.label} variant="outline" className="gap-1 text-[11px]">
                        {item.done ? <CheckCircle2 className="h-3 w-3 text-success" weight="fill" /> : <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" aria-hidden />}
                        {item.label}
                      </Badge>
                    ))}
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        {!selectedRegion ? (
          <Card>
            <CardContent className="py-16 text-center text-sm text-muted-foreground">
              Select a region to continue onboarding.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Globe className="h-4 w-4 text-brand-blue" />
                  Region Summary
                </CardTitle>
                <CardDescription>
                  Kerala is shown as the current production runtime. Other regions get their own Firebase backend and are prepared here step by step.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2 text-sm">
                  <p><span className="font-medium">Region:</span> {selectedRegion.regionName} ({selectedRegion.regionCode})</p>
                  <p><span className="font-medium">Firebase Project:</span> {selectedRegion.firebaseProjectId || "Pending"}</p>
                  <p><span className="font-medium">Web API Key:</span> {selectedRegion.firebaseApiKey ? "Configured" : "Pending"}</p>
                  <p><span className="font-medium">Web App ID:</span> {selectedRegion.firebaseWebAppId || "Pending"}</p>
                  <p><span className="font-medium">Storage Bucket:</span> {selectedRegion.storageBucket || "Pending"}</p>
                  <p><span className="font-medium">Region Admin:</span> {selectedRegion.regionAdminEmail || "Pending"}</p>
                  <p><span className="font-medium">Encrypted HQ connection:</span> {selectedRegion.persistentConnectionReady ? "Ready" : "Pending"}</p>
                  <p><span className="font-medium">Hosting (legacy Vercel):</span> {selectedRegion.vercelProjectName || "Pending"}</p>
                  <p><span className="font-medium">Regional App:</span> {selectedRegion.vercelProductionUrl || "Pending"}</p>
                  <p><span className="font-medium">Onboarding:</span>{" "}
                    <Badge variant="secondary" className="align-middle">
                      {selectedRegion.onboardingMode === "automated" ? "Automated" : "BYO Firebase"}
                    </Badge>
                  </p>
                  <p><span className="font-medium">Android App ID:</span> {selectedRegion.androidAppId || "Pending"}</p>
                  <p><span className="font-medium">Android Package:</span> {selectedRegion.androidPackageName || "Pending"}</p>
                  <p><span className="font-medium">Database setup:</span>{" "}
                    {selectedRegion.onboardingChecklist?.rulesDeployed &&
                    selectedRegion.onboardingChecklist?.indexesDeployed &&
                    selectedRegion.onboardingChecklist?.storageBucketVerified
                      ? "Rules, indexes and bucket applied"
                      : "Pending"}
                  </p>
                  <p><span className="font-medium">Locked domains:</span>{" "}
                    {(selectedRegion.allowedDomains ?? []).length > 0
                      ? selectedRegion.allowedDomains!.join(", ")
                      : "Not locked"}
                  </p>
                </div>
                <div className="rounded-xl border p-4">
                  <p className="text-sm font-semibold">Wizard Progress</p>
                  <div className="mt-3 space-y-2">
                    {selectedChecklist.map((item) => (
                      <div key={item.label} className="flex items-center gap-2 text-sm">
                        <CheckCircle2 className={`h-4 w-4 ${item.done ? "text-success" : "text-muted-foreground"}`} />
                        <span>{item.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">1. Region Metadata</CardTitle>
                <CardDescription>
                  Save the region details and Firebase web app values here. Service-account credentials are stored encrypted so HQ can reconnect to each region for consolidated reporting and deployment setup.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Region Code</Label>
                  <Input value={form.regionCode} disabled />
                </div>
                <div className="space-y-1.5">
                  <Label>Region Name</Label>
                  <Input
                    value={form.regionName}
                    onChange={(e) => setForm((current) => ({ ...current, regionName: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Firebase Project ID</Label>
                  <Input
                    value={form.firebaseProjectId}
                    onChange={(e) => setForm((current) => ({ ...current, firebaseProjectId: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Firebase Web API Key</Label>
                  <Input
                    value={form.firebaseApiKey}
                    onChange={(e) => setForm((current) => ({ ...current, firebaseApiKey: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Firebase Web App ID</Label>
                  <Input
                    value={form.firebaseWebAppId}
                    onChange={(e) => setForm((current) => ({ ...current, firebaseWebAppId: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Storage Bucket</Label>
                  <Input
                    value={form.storageBucket}
                    onChange={(e) => setForm((current) => ({ ...current, storageBucket: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Auth Domain</Label>
                  <Input
                    value={form.authDomain}
                    onChange={(e) => setForm((current) => ({ ...current, authDomain: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Messaging Sender ID</Label>
                  <Input
                    value={form.messagingSenderId}
                    onChange={(e) => setForm((current) => ({ ...current, messagingSenderId: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Measurement ID</Label>
                  <Input
                    value={form.measurementId}
                    onChange={(e) => setForm((current) => ({ ...current, measurementId: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label>Region Admin Email</Label>
                  <Input
                    type="email"
                    value={form.regionAdminEmail}
                    onChange={(e) => setForm((current) => ({ ...current, regionAdminEmail: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="md:col-span-2 flex justify-end">
                  <Button onClick={handleSaveMetadata} disabled={isSaving || selectedRegion.isSynthetic}>
                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Save Metadata
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">2. Manual Firebase Console Setup</CardTitle>
                <CardDescription>
                  These three Firebase Console actions should be done manually by HQ for every new region before validation.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  {guidedSetupSteps.map((step) => (
                    <Card key={step.label} className={step.done ? "border-success/40 bg-success/5" : "border-dashed"}>
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <CheckCircle2 className={`h-4 w-4 ${step.done ? "text-success" : "text-muted-foreground"}`} />
                          {step.label}
                        </CardTitle>
                        <CardDescription className="text-xs leading-5">
                          {step.description}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="pt-0">
                        {step.href ? (
                          <Button asChild variant="outline" size="sm" className="w-full">
                            <a href={step.href} target="_blank" rel="noreferrer">
                              Open Console
                              <ExternalLink className="ml-2 h-3.5 w-3.5" />
                            </a>
                          </Button>
                        ) : (
                          <Badge variant="outline">Link available after metadata is saved</Badge>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
                {firebaseConsoleLinks && (
                  <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
                    <p className="font-medium text-foreground">Helpful console shortcuts</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button asChild variant="ghost" size="sm">
                        <a href={firebaseConsoleLinks.overview} target="_blank" rel="noreferrer">
                          Overview
                          <ExternalLink className="ml-2 h-3.5 w-3.5" />
                        </a>
                      </Button>
                      <Button asChild variant="ghost" size="sm">
                        <a href={firebaseConsoleLinks.projectSettings} target="_blank" rel="noreferrer">
                          Project settings
                          <ExternalLink className="ml-2 h-3.5 w-3.5" />
                        </a>
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="h-4 w-4 text-brand-gold" />
                  3. Validate The Region Backend
                </CardTitle>
                <CardDescription>
                  Upload the region&apos;s service-account JSON file, then recheck Firestore, Authentication, and Storage from this wizard.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="space-y-2">
                    <Label>Service account JSON or Base64 payload</Label>
                    <Textarea
                      value={serviceAccountPayload}
                      onChange={(e) => {
                        setServiceAccountPayload(e.target.value);
                        if (!e.target.value.trim()) {
                          setServiceAccountFileName("");
                        }
                      }}
                      placeholder="Paste service account JSON or Base64 here"
                      rows={8}
                      spellCheck={false}
                      disabled={selectedRegion.isSynthetic}
                    />
                    <p className="text-xs text-muted-foreground">
                      This stays only in this browser session. Nothing secret is saved in Kerala Firestore.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="service-account-file">Upload JSON file</Label>
                    <Input
                      id="service-account-file"
                      type="file"
                      accept=".json,application/json,text/plain"
                      onChange={handleServiceAccountFile}
                      disabled={selectedRegion.isSynthetic}
                    />
                    <div className="rounded-xl border p-3 text-sm">
                      <p className="font-medium text-foreground">Loaded credential</p>
                      <p className="mt-1 text-muted-foreground">
                        {serviceAccountFileName || (serviceAccountPayload.trim() ? "Pasted manually" : "Nothing loaded yet")}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button onClick={handleValidateRegion} disabled={isValidating || selectedRegion.isSynthetic}>
                    {isValidating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                    Recheck Firebase Readiness
                  </Button>
                  <Button variant="secondary" onClick={handleSeedRegion} disabled={isSeeding || selectedRegion.isSynthetic}>
                    {isSeeding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Database className="mr-2 h-4 w-4" />}
                    Seed Defaults
                  </Button>
                </div>
                {validationMessages.length > 0 && (
                  <Alert>
                    <AlertTitle>Readiness Results</AlertTitle>
                    <AlertDescription>
                      <ul className="list-disc pl-5 space-y-1">
                        {validationMessages.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Rocket className="h-4 w-4 text-brand-blue" />
                  4. Create First Regional Admin
                </CardTitle>
                <CardDescription>
                  This user becomes the first admin inside the region&apos;s own Firebase Auth tenant/project.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Admin Email</Label>
                  <Input
                    type="email"
                    value={adminForm.adminEmail}
                    onChange={(e) => setAdminForm((current) => ({ ...current, adminEmail: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Display Name</Label>
                  <Input
                    value={adminForm.adminDisplayName}
                    onChange={(e) => setAdminForm((current) => ({ ...current, adminDisplayName: e.target.value }))}
                    placeholder="Regional Admin"
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label>Temporary Password</Label>
                  <Input
                    type="password"
                    value={adminForm.adminPassword}
                    onChange={(e) => setAdminForm((current) => ({ ...current, adminPassword: e.target.value }))}
                    disabled={selectedRegion.isSynthetic}
                  />
                </div>
                <div className="md:col-span-2 flex justify-end">
                  <Button onClick={handleCreateAdmin} disabled={isCreatingAdmin || selectedRegion.isSynthetic}>
                    {isCreatingAdmin ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                    Create Region Admin
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Rocket className="h-4 w-4 text-brand-blue" />
                  5. Automate Provisioning
                </CardTitle>
                <CardDescription>
                  Run automated provisioning steps or check region readiness. Each step is idempotent and retryable.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleAutomate}
                    disabled={isAutomating || selectedRegion.isSynthetic}
                  >
                    {isAutomating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                    Full Automation
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCheckReadiness}
                    disabled={isChecking || selectedRegion.isSynthetic}
                  >
                    {isChecking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                    Check Readiness
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleProvisionVercel}
                    disabled={isProvisioning || selectedRegion.isSynthetic}
                  >
                    {isProvisioning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe className="mr-2 h-4 w-4" />}
                    Provision hosting (legacy)
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDatabaseSetup}
                    disabled={isSettingUpDatabase || selectedRegion.isSynthetic}
                  >
                    {isSettingUpDatabase ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Database className="mr-2 h-4 w-4" />}
                    Apply database setup
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleAddDomain}
                    disabled={isAddingDomain || selectedRegion.isSynthetic}
                  >
                    {isAddingDomain ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}
                    Add Domain
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePollAutomation}
                    disabled={isPolling || selectedRegion.isSynthetic}
                  >
                    {isPolling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                    Poll Status
                  </Button>
                </div>

                {/* Automation Job Status */}
                {automationJob && (
                  <div className="rounded-xl border p-4 space-y-3">
                    <p className="text-sm font-medium">Automation Job: <Badge variant={automationJob.status === "completed" ? "default" : automationJob.status === "failed" ? "destructive" : "secondary"}>{automationJob.status}</Badge></p>
                    <div className="space-y-1.5">
                      {automationJob.steps?.map((step: any, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-sm">
                          <span className={`h-2 w-2 rounded-full ${step.status === "completed" ? "bg-success" : step.status === "failed" ? "bg-destructive" : step.status === "running" ? "bg-warning animate-pulse" : "bg-muted-foreground/30"}`} />
                          <span className="flex-1">{step.stepId}</span>
                          {step.status === "completed" && <CheckCircle2 className="h-3.5 w-3.5 text-success" />}
                          {step.status === "failed" && <span className="text-destructive text-xs">{step.error}</span>}
                          {step.status === "skipped" && <span className="text-muted-foreground text-xs">Skipped</span>}
                          {step.elapsedMs ? <span className="text-xs text-muted-foreground">{(step.elapsedMs / 1000).toFixed(1)}s</span> : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Automation Error */}
                {automationError && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Automation Error</AlertTitle>
                    <AlertDescription>{automationError}</AlertDescription>
                  </Alert>
                )}

                {/* Readiness Results */}
                {readinessResult && (
                  <div className="rounded-xl border p-4 space-y-2">
                    <p className="text-sm font-medium">Readiness: <Badge variant={readinessResult.healthy ? "default" : "destructive"}>{readinessResult.healthy ? "Healthy" : "Issues Found"}</Badge></p>
                    <div className="space-y-1.5">
                      {readinessResult.checks?.map((check: any, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-sm">
                          {check.passed ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <AlertTriangle className="h-3.5 w-3.5 text-destructive" />}
                          <span className="flex-1">{check.label}</span>
                          <span className="text-xs text-muted-foreground">{check.passed ? "OK" : check.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {databaseSetupResult && (
                  <div className="rounded-xl border p-4 space-y-2">
                    <p className="text-sm font-medium">
                      Database setup:{" "}
                      <Badge variant={databaseSetupResult.ok ? "default" : "destructive"}>
                        {databaseSetupResult.ok ? "Applied" : "Incomplete"}
                      </Badge>
                    </p>
                    <div className="space-y-1.5 text-sm">
                      {[
                        ["Firestore rules", databaseSetupResult.steps?.firestoreRules],
                        ["Storage rules", databaseSetupResult.steps?.storageRules],
                        ["Indexes", databaseSetupResult.steps?.indexes],
                        ["Storage bucket", databaseSetupResult.steps?.bucket],
                      ].map(([label, value]: any) =>
                        value ? (
                          <div key={label} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-success" />
                            <span className="flex-1">{label}</span>
                            <span className="text-xs text-muted-foreground">
                              {typeof value === "string" ? value : "OK"}
                            </span>
                          </div>
                        ) : null,
                      )}
                    </div>
                    {databaseSetupResult.failedStep && (
                      <p className="text-xs text-destructive">
                        Failed at {databaseSetupResult.failedStep}.{" "}
                        {databaseSetupResult.error}
                      </p>
                    )}
                  </div>
                )}

                {/* Domain dialog */}
                {showDomainDialog && (
                  <div className="rounded-xl border p-4 space-y-3">
                    <p className="text-sm font-medium">Add Custom Domain</p>
                    <div className="flex gap-2">
                      <Input
                        value={domainInput}
                        onChange={(e) => setDomainInput(e.target.value)}
                        placeholder="karnataka.cisskerala.app"
                      />
                      <Button onClick={handleConfirmDomain} disabled={isAddingDomain}>
                        {isAddingDomain ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
                      </Button>
                    </div>
                    {domainResult && (
                      <div className="text-sm space-y-1 text-muted-foreground">
                        <p className="text-success font-medium">
                          Locked domains:{" "}
                          {(domainResult.domains ?? domainResult.added ?? []).join(", ") ||
                            domainResult.domain}
                        </p>
                        {(domainResult.dnsInstructions ??
                          [domainResult.dnsInstruction])
                          .filter(Boolean)
                          .map((instruction: string, index: number) => (
                            <p key={index} className="text-xs">
                              {instruction}
                            </p>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Handoff Panel */}
                {handoffPanel && (
                  <Alert className="border-brand-gold bg-brand-gold/5">
                    <ShieldCheck className="h-4 w-4 text-brand-gold" />
                    <AlertTitle>Admin Handoff Panel</AlertTitle>
                    <AlertDescription className="space-y-1 mt-2">
                      <p>Share these with the new state admin securely:</p>
                      <div className="text-xs space-y-1 mt-2">
                        <p><strong>URL:</strong> {handoffPanel.url}</p>
                        <p><strong>Email:</strong> {handoffPanel.email}</p>
                        <p><strong>Password Reset Link:</strong> {handoffPanel.resetLink}</p>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                {selectedRegion.vercelProductionUrl ? (
                  <div className="text-sm">
                    <span className="font-medium">Regional App:</span>{" "}
                    <a href={selectedRegion.vercelProductionUrl} target="_blank" rel="noreferrer" className="text-brand-blue hover:underline">
                      {selectedRegion.vercelProductionUrl}
                    </a>
                    {selectedRegion.vercelProjectUrl && (
                      <span className="ml-2">
                        <a href={selectedRegion.vercelProjectUrl} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline">
                          (Vercel project)
                        </a>
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No Vercel project yet — Vercel is retired; deploy via Firebase App Hosting (onboarding runbook step 5).
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>New Region</DialogTitle>
            <DialogDescription>
              Create a region record first. You can validate the region Firebase backend and seed it afterward.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Region Code *</Label>
              <Input
                value={createForm.regionCode}
                maxLength={8}
                onChange={(e) => setCreateForm((current) => ({ ...current, regionCode: e.target.value.toUpperCase() }))}
                placeholder="TN"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Region Name *</Label>
              <Input
                value={createForm.regionName}
                onChange={(e) => setCreateForm((current) => ({ ...current, regionName: e.target.value }))}
                placeholder="Tamil Nadu"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Firebase Project ID *</Label>
              <Input
                value={createForm.firebaseProjectId}
                onChange={(e) => setCreateForm((current) => ({ ...current, firebaseProjectId: e.target.value }))}
                placeholder="ciss-tamilnadu"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Firebase Web API Key</Label>
              <Input
                value={createForm.firebaseApiKey}
                onChange={(e) => setCreateForm((current) => ({ ...current, firebaseApiKey: e.target.value }))}
                placeholder="AIza..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Firebase Web App ID</Label>
              <Input
                value={createForm.firebaseWebAppId}
                onChange={(e) => setCreateForm((current) => ({ ...current, firebaseWebAppId: e.target.value }))}
                placeholder="1:xxxx:web:xxxx"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Storage Bucket *</Label>
              <Input
                value={createForm.storageBucket}
                onChange={(e) => setCreateForm((current) => ({ ...current, storageBucket: e.target.value }))}
                placeholder="project.firebasestorage.app"
              />
              <p className="text-xs text-muted-foreground">
                Required for BYO Firebase: documents, attendance photos and training
                material use this bucket.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Auth Domain</Label>
              <Input
                value={createForm.authDomain}
                onChange={(e) => setCreateForm((current) => ({ ...current, authDomain: e.target.value }))}
                placeholder="project.firebaseapp.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Messaging Sender ID</Label>
              <Input
                value={createForm.messagingSenderId}
                onChange={(e) => setCreateForm((current) => ({ ...current, messagingSenderId: e.target.value }))}
                placeholder="1234567890"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Measurement ID</Label>
              <Input
                value={createForm.measurementId}
                onChange={(e) => setCreateForm((current) => ({ ...current, measurementId: e.target.value }))}
                placeholder="G-XXXXXXX"
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Region Admin Email</Label>
              <Input
                type="email"
                value={createForm.regionAdminEmail}
                onChange={(e) => setCreateForm((current) => ({ ...current, regionAdminEmail: e.target.value }))}
                placeholder="regional-admin@example.com"
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Locked domains</Label>
              <Textarea
                rows={2}
                value={createForm.allowedDomains}
                onChange={(e) => setCreateForm((current) => ({ ...current, allowedDomains: e.target.value }))}
                placeholder={"ciss-tn.in\n*.ciss-tn.in"}
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">
                One hostname per line. The regional deployment will refuse every other Host.
                Leave empty to keep the deployment unlocked until it is enrolled.
              </p>
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Android google-services.json (optional)</Label>
              <Textarea
                rows={4}
                value={createForm.googleServicesJson}
                onChange={(e) => setCreateForm((current) => ({ ...current, googleServicesJson: e.target.value }))}
                placeholder='{"project_info":{"project_id":"..."},"client":[...]}'
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">
                Paste the state&apos;s Firebase Android config. The Android app initialises Firebase
                dynamically from the region config, so this is only needed to fill the Android app
                ID/key automatically and for a state-specific APK build.
              </p>
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Service account JSON</Label>
              <Textarea
                rows={4}
                value={createForm.serviceAccountJson}
                onChange={(e) => setCreateForm((current) => ({ ...current, serviceAccountJson: e.target.value }))}
                placeholder='{"type":"service_account","project_id":"...","private_key":"..."}'
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">
                From the state project&apos;s Firebase settings. It is validated against the project
                and stored AES-GCM encrypted; it is never returned to this page again.
              </p>
            </div>
          </div>
          <div className="mt-2 flex justify-end gap-3">
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateRegion} disabled={isCreating}>
              {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Create Region
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
