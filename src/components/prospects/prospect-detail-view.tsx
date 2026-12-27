"use client";

// Discover DETAIL page (/prospects/[searchId]). The dedicated workspace for one
// user-owned search: summary cards, company + email-format details and evidence,
// Add 10 More, role filters, the People table with selection/export/import, and
// pagination. It loads entirely from the route searchId (never from list-page
// React state), so it works on direct load, refresh, or a new tab.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Building2,
  Check,
  CircleCheck,
  Clock3,
  CodeXml,
  ChevronDown,
  Compass,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Info,
  LoaderCircle,
  Link2,
  Mail,
  MapPin,
  Pencil,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  UserPlus,
  UserRoundSearch,
  Users,
  X
} from "lucide-react";

import { AppConfirmDialog } from "@/components/app-confirm-dialog";
import { CircularCloseButton } from "@/components/circular-close-button";
import { SuggestionInput } from "@/components/prospects/suggestion-input";
import { COMMON_LOCATION_LABELS, COMMON_ROLE_LABELS } from "@/services/prospects/discover-canonical-labels";
import { titleCaseLabel } from "@/services/prospects/discover-suggestions";
import { normalizeBusinessDomainInput } from "@/services/prospects/prospect-normalization";

import {
  ADD_MORE_DISCOVER_PEOPLE_MUTATION,
  CANCEL_SEARCH_MUTATION,
  COMPANY_DETAIL_QUERY,
  CREATE_PROSPECT_IMPORT_MUTATION,
  DELETE_COMPANY_MUTATION,
  DISCOVER_SEARCH_LIVE_STATE_QUERY,
  DISCOVER_COMPANY_EMAIL_FORMAT_MUTATION,
  DISCOVER_QUOTA_QUERY,
  PEOPLE_PAGE_SIZE,
  PEOPLE_QUERY,
  PREPARE_PROSPECT_EXPORT_MUTATION,
  PROCESS_SEARCH_MUTATION,
  PROSPECT_SEARCH_BY_ID_QUERY,
  REFRESH_COMPANY_EMAIL_FORMAT_MUTATION,
  REVIEW_PROSPECT_SELECTION_MUTATION,
  SEARCH_COMPANY_ROLE_MUTATION,
  SET_COMPANY_EMAIL_INFERENCE_OVERRIDE_MUTATION,
  buildPeopleVariables,
  prospectGraphql,
  type CompanyDetail,
  type CompanySearchNode,
  type ConfidenceLevel,
  type Connection,
  type DiscoverQuota,
  type DiscoverSearchLiveState,
  type DiscoverSearchExpansion,
  type PersonNode,
  type PositionCategory,
  type PreparedProspectExport,
  type ProspectImportResult,
  type ProspectSelectionInput,
  type ProspectSelectionReview,
  type ProspectSearchNode,
  type ProspectSearchStatus
} from "@/components/prospects/prospect-graphql";
import {
  ADD_MORE_CANCEL_LABEL,
  ADD_MORE_CHOOSE_ROLE_HINT,
  ADD_MORE_CONFIRM_LABEL,
  ADD_MORE_DIALOG_NOTE,
  ADD_MORE_DIALOG_SUBTITLE,
  ADD_MORE_DIALOG_TITLE,
  ADD_MORE_LOADING_LABEL,
  ADD_MORE_NO_RESULTS_BODY,
  ADD_MORE_NO_RESULTS_CLOSE_LABEL,
  ADD_MORE_NO_RESULTS_HINT,
  ADD_MORE_NO_RESULTS_TITLE,
  ADD_MORE_PEOPLE_BUTTON_LABEL,
  ADD_MORE_PEOPLE_LABEL,
  ADD_MORE_PEOPLE_TOOLTIP,
  ALL_LOCATIONS_LABEL,
  ALL_ROLES_LABEL,
  CLEAR_FILTERS_LABEL,
  COMPANY_SEARCH_BUTTON_LABEL,
  COMPANY_SEARCH_CLOSE_LABEL,
  COMPANY_SEARCH_HELPER,
  COMPANY_SEARCH_LOADING_LABEL,
  COMPANY_SEARCH_LOCATION_LABEL,
  COMPANY_SEARCH_LOCATION_PLACEHOLDER,
  COMPANY_SEARCH_MISS_TITLE,
  COMPANY_SEARCH_ROLE_LABEL,
  COMPANY_SEARCH_ROLE_PLACEHOLDER,
  COMPANY_SEARCH_SUBTITLE,
  COMPANY_SEARCH_TITLE,
  COMPANY_SEARCH_TOOLTIP_BODY,
  COMPANY_SEARCH_TOOLTIP_TITLE,
  COMPANY_SEARCH_TRIGGER_LABEL,
  EXTERNAL_LINK_REL,
  EXTERNAL_LINK_TARGET,
  FILTERED_PEOPLE_EMPTY_BODY,
  FILTERED_PEOPLE_EMPTY_TITLE,
  INFERRED_EMAIL_NOTICE,
  NO_RESULTS_BACK_LABEL,
  NO_RESULTS_BODY,
  NO_RESULTS_COMPLETED_NOTE,
  NO_RESULTS_RETRY_LABEL,
  NO_RESULTS_RETRYING_LABEL,
  NO_RESULTS_TITLE,
  addMoreDisabledReason,
  addMoreSearchLabel,
  buildLocationFilterOptions,
  buildProspectSelectionInput,
  buildProspectSelectionScope,
  buildQualitySegments,
  canSearchCompanyAgain,
  companySearchDisabledReason,
  companySearchNoResultsMessage,
  companySearchSuccessMessage,
  confidenceBadge,
  deriveDiscoverSearchUiState,
  discoverSearchStatusBadge,
  groupStatusBadge,
  isNoResultsSearch,
  isActiveDiscoverExpansion,
  isActivelyProcessing,
  createEmptyProspectSelection,
  deriveDiscoverQualitySummary,
  discoverProcessingStageLabel,
  describeQualitySummary,
  emailConfidenceFromUsableRate,
  emailFormatEvidenceSummary,
  emailStatusBadge,
  formatDateTime,
  formatPageLabel,
  formatNextAvailability,
  formatSearchError,
  formatShowingLabel,
  getPageSelectionState,
  getProspectSelectionCount,
  groupedRoleLabels,
  latestCompanySearchMiss,
  isEmailCopyable,
  isProcessQuotaBlocked,
  isProspectSelected,
  personLocation,
  qualityPercent,
  resolveAddMoreTarget,
  resolveNextEmailFormatMode,
  resolvePageCount,
  resolveSelectedSearchView,
  selectAllMatchingProspects,
  shouldShowAddMore,
  scopeMatchesSelection,
  togglePageProspectSelection,
  toggleProspectSelection,
  type AddMoreCandidateSearch,
  type AddMoreTarget,
  type EmailFormatActionMode,
  type LocationFilterOption,
  type PageSelectionState,
  type ProspectSelectionScope,
  type ProspectSelectionState,
  type QualitySegmentTone
} from "@/components/prospects/prospect-view";
import {
  resolveCompanyRoleSearchAction,
  COMPANY_ROLE_SEARCH_MESSAGES,
  validateCompanyRoleSearchInput
} from "@/services/prospects/discover-company-role-search";
import {
  BadgePill,
  DisabledState,
  EmptyState,
  EMAIL_PATTERN_OPTIONS,
  QuotaIndicator,
  QuotaStatChip,
  type ActionNotice,
  type ReviewIntent
} from "@/components/prospects/prospects-shared";
import { useManual } from "@/components/manual/ManualProvider";
import { useDiscoverLivePolling } from "@/components/prospects/use-discover-live-polling";
import { LinkedInNote } from "@/components/prospects/linkedin-note";
import styles from "@/components/prospects/prospects-dashboard.module.css";

const DELETE_COMPANY_ERROR = "This company could not be deleted. Please try again.";
const DEFAULT_MANUAL_PATTERN = "first.last";
const INFERRED_EMAIL_TOOLTIP_ID = "discover-inferred-email-tooltip";

// Disclosure pair id: the premium header trigger points aria-controls here and
// the collapsible "Search this company" panel carries it.
const COMPANY_SEARCH_PANEL_ID = "discover-company-search-panel";

// People filter <select> sentinels. Both dropdowns reserve a non-colliding
// value for their "show everything" option: role categories are uppercase enum
// tokens and location keys are normalized/blank ("" = "Any location"), so these
// double-underscore values can never match a real option.
const ALL_ROLES_VALUE = "__all_roles__";
const ALL_LOCATIONS_VALUE = "__all_locations__";
const PEOPLE_SEARCH_DEBOUNCE_MS = 250;

type DetailStage = "ready" | "draft" | "processing" | "failed";
type ActiveLiveTarget = {
  id: string;
  searchActive: boolean;
  expansionId: string | null;
};
type CompanySearchNotice = {
  tone: "info" | "error";
  message: string;
  field?: "ROLE" | "LOCATION";
};

function resolveDetailStage(search: ProspectSearchNode | null): DetailStage | null {
  if (!search) {
    return null;
  }
  // A zero-result search (NO_RESULTS, or a legacy READY row with nobody) has
  // none of the ready-stage targets on the page — no guided tour applies.
  if (isNoResultsSearch(search)) {
    return null;
  }
  if (search.status === "READY") {
    return "ready";
  }
  if (search.status === "DRAFT") {
    return "draft";
  }
  if (search.status === "FAILED") {
    return "failed";
  }
  if (search.status === "CANCELED") {
    return null;
  }
  return "processing";
}

export function ProspectDetailView({ searchId, featureEnabled }: { searchId: string; featureEnabled: boolean }) {
  const router = useRouter();
  const [disabled, setDisabled] = useState(!featureEnabled);

  const [search, setSearch] = useState<ProspectSearchNode | null>(null);
  const [searchLoading, setSearchLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const searchReq = useRef(0);

  const [company, setCompany] = useState<CompanyDetail | null>(null);
  const [companyLoading, setCompanyLoading] = useState(false);
  const companyReq = useRef(0);

  const [activeCategory, setActiveCategory] = useState<PositionCategory | null>(null);
  // Canonical location-chip key ("" = the "Any location" group); null = all.
  const [activeLocation, setActiveLocation] = useState<string | null>(null);

  const [people, setPeople] = useState<PersonNode[]>([]);
  const [peopleTotal, setPeopleTotal] = useState(0);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [peopleHasNext, setPeopleHasNext] = useState(false);
  const [peopleEndCursor, setPeopleEndCursor] = useState<string | null>(null);
  const [peoplePageIndex, setPeoplePageIndex] = useState(0);
  const peopleAfterCursors = useRef<(string | null)[]>([null]);
  const peopleReq = useRef(0);
  const peopleFilterTimer = useRef<number | null>(null);

  const [peopleFilter, setPeopleFilter] = useState("");
  // Presentation-only: whether the compact People-header search is open.
  // The query itself stays in peopleFilter; this never affects what is searched.
  const [peopleSearchOpen, setPeopleSearchOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selection, setSelection] = useState<ProspectSelectionState>(() => createEmptyProspectSelection());
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewIntent, setReviewIntent] = useState<ReviewIntent>("download");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [review, setReview] = useState<ProspectSelectionReview | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [preparingExport, setPreparingExport] = useState(false);
  const [creatingImport, setCreatingImport] = useState(false);

  const [quota, setQuota] = useState<DiscoverQuota | null>(null);
  const [processing, setProcessing] = useState(false);
  // "Search this company" (same company, new role/location) form state. The
  // form lives in a collapsible panel that is CLOSED by default — only the
  // premium header trigger is visible until the user asks for the form.
  const [companySearchOpen, setCompanySearchOpen] = useState(false);
  const companySearchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [companyRoleTitle, setCompanyRoleTitle] = useState("");
  const [companyRoleLocation, setCompanyRoleLocation] = useState("");
  const [companySearching, setCompanySearching] = useState(false);
  const [pendingSearchIds, setPendingSearchIds] = useState<string[]>([]);
  const [companySearchNotice, setCompanySearchNotice] = useState<CompanySearchNotice | null>(null);
  const [expanding, setExpanding] = useState(false);
  const [showAddMoreDialog, setShowAddMoreDialog] = useState(false);
  // A completed expansion that added nobody answers in a centered dialog — never
  // by taking the button away and never as an inline note in the People card.
  const [noMorePeopleOpen, setNoMorePeopleOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [companyPendingDeletion, setCompanyPendingDeletion] = useState<CompanyDetail | null>(null);
  const [deleteCompanyError, setDeleteCompanyError] = useState<string | null>(null);
  const [refreshingFormat, setRefreshingFormat] = useState(false);
  // ONE exclusive correction mode drives the email-format editors. The editors
  // render inside a single stable container, so repeated clicks can only swap
  // the active editor — never append another form.
  const [formatActionMode, setFormatActionMode] = useState<EmailFormatActionMode>("none");
  const [formatSourceUrl, setFormatSourceUrl] = useState("");
  const [manualEmailDomain, setManualEmailDomain] = useState("");
  const [manualEmailPattern, setManualEmailPattern] = useState(DEFAULT_MANUAL_PATTERN);
  const [manualConfidence, setManualConfidence] = useState<ConfidenceLevel>("HIGH");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);

  const selectedView = resolveSelectedSearchView(search);
  const durableExpansions = useMemo(
    () =>
      [search, ...(company?.searches ?? [])]
        .flatMap((entry) =>
          entry && deriveDiscoverSearchUiState(entry).isExpansionActive && entry.latestExpansion
            ? [entry.latestExpansion]
            : []
        )
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [company?.searches, search]
  );
  const activeExpansion = durableExpansions[0] ?? null;
  const addingMore = expanding || Boolean(activeExpansion);
  const activeLiveTargets = useMemo(() => {
    const targets = new Map<string, ActiveLiveTarget>();
    const include = (entry: {
      id: string;
      status: ProspectSearchStatus;
      peopleCount: number;
      latestExpansion?: DiscoverSearchExpansion | null;
    }) => {
      const searchActive = isActivelyProcessing(entry.status);
      const expansionId = deriveDiscoverSearchUiState({
        status: entry.status,
        peopleCount: entry.peopleCount,
        latestExpansion: entry.latestExpansion
      }).isExpansionActive
        ? entry.latestExpansion?.id ?? null
        : null;
      if (searchActive || expansionId) {
        targets.set(entry.id, { id: entry.id, searchActive, expansionId });
      }
    };
    if (search) include(search);
    for (const entry of company?.searches ?? []) include(entry);
    for (const id of pendingSearchIds) {
      const existing = targets.get(id);
      targets.set(id, existing ?? { id, searchActive: true, expansionId: null });
    }
    return [...targets.values()];
  }, [company?.searches, pendingSearchIds, search]);
  const hasActiveSearch = activeLiveTargets.some((target) => target.searchActive);

  const { manual: discoverManual, isOpen: manualOpen, openManualStage, isStageComplete } = useManual();
  const autoTourStagesRef = useRef<Set<string>>(new Set());

  const loadQuota = useCallback(async () => {
    const result = await prospectGraphql<{ discoverQuota: DiscoverQuota }>(DISCOVER_QUOTA_QUERY);
    if (result.disabled) {
      setDisabled(true);
      return;
    }
    if (result.data?.discoverQuota) {
      setQuota(result.data.discoverQuota);
    }
  }, []);

  const loadCompany = useCallback(async (companyId: string) => {
    const req = ++companyReq.current;
    setCompanyLoading(true);
    const result = await prospectGraphql<{ company: CompanyDetail | null }>(COMPANY_DETAIL_QUERY, { id: companyId });
    if (req !== companyReq.current) {
      return;
    }
    if (result.disabled) {
      setDisabled(true);
    } else if (result.data?.company) {
      setCompany(result.data.company);
    }
    setCompanyLoading(false);
  }, []);

  const loadPeople = useCallback(
    async (args: {
      companyId: string;
      category: PositionCategory | null;
      location: string | null;
      search?: string | null;
      pageIndex: number;
      after: string | null;
    }) => {
      const req = ++peopleReq.current;
      setPeopleLoading(true);
      setPeopleError(null);
      const result = await prospectGraphql<{ people: Connection<PersonNode> }>(
        PEOPLE_QUERY,
        buildPeopleVariables({
          companyId: args.companyId,
          category: args.category,
          location: args.location,
          search: args.search,
          after: args.after
        })
      );
      if (req !== peopleReq.current) {
        return;
      }
      if (result.disabled) {
        setDisabled(true);
        setPeopleLoading(false);
        return;
      }
      if (result.error || !result.data) {
        setPeopleError(result.error ?? "Could not load people.");
        setPeopleLoading(false);
        return;
      }
      const connection = result.data.people;
      setPeople(connection.edges.map((edge) => edge.node));
      setPeopleTotal(connection.totalCount);
      setPeopleHasNext(connection.pageInfo.hasNextPage);
      setPeopleEndCursor(connection.pageInfo.endCursor);
      setPeoplePageIndex(args.pageIndex);
      setPeopleLoading(false);
    },
    []
  );

  const clearPeopleTextSearch = useCallback(() => {
    if (peopleFilterTimer.current !== null) {
      window.clearTimeout(peopleFilterTimer.current);
      peopleFilterTimer.current = null;
    }
    setPeopleFilter("");
    setPeopleQuery("");
  }, []);

  const resetPeopleState = useCallback(() => {
    peopleAfterCursors.current = [null];
    setPeople([]);
    setPeopleTotal(0);
    setPeopleHasNext(false);
    setPeopleEndCursor(null);
    setPeoplePageIndex(0);
    clearPeopleTextSearch();
  }, [clearPeopleTextSearch]);

  // Load the search by route id, then its company + people when it is READY.
  // Preserves the active category/location on a silent refresh (keeps the
  // current view).
  const loadDetail = useCallback(
    async (options: {
      category?: PositionCategory | null;
      location?: string | null;
      search?: string | null;
      silent?: boolean;
    } = {}) => {
      const category = options.category ?? null;
      const location = options.location ?? null;
      const textSearch = options.search ?? null;
      const req = ++searchReq.current;
      if (!options.silent) setSearchLoading(true);
      const result = await prospectGraphql<{ prospectSearch: ProspectSearchNode | null }>(PROSPECT_SEARCH_BY_ID_QUERY, {
        id: searchId
      });
      if (req !== searchReq.current) {
        return;
      }
      if (result.disabled) {
        setDisabled(true);
        setSearchLoading(false);
        return;
      }
      setDisabled(false);
      const node = result.data?.prospectSearch ?? null;
      if (!node) {
        setNotFound(true);
        setSearch(null);
        setSearchLoading(false);
        return;
      }
      setNotFound(false);
      setSearch(node);
      setSearchLoading(false);
      // A zero-result search renders the clean no-results state only — never
      // load the company dashboard or an empty people table for it.
      if (node.status === "READY" && node.company && !isNoResultsSearch(node)) {
        peopleAfterCursors.current = [null];
        await loadCompany(node.company.id);
        await loadPeople({ companyId: node.company.id, category, location, search: textSearch, pageIndex: 0, after: null });
      } else {
        setCompany(null);
        resetPeopleState();
      }
    },
    [loadCompany, loadPeople, resetPeopleState, searchId]
  );

  // A completion refresh is intentionally separate from status polling. It
  // preserves the current People filters, cursor page, selection, and scroll;
  // unlike loadDetail's initial-load path it never clears or resets the table.
  const refreshCompletedData = useCallback(async () => {
    const req = ++searchReq.current;
    const result = await prospectGraphql<{ prospectSearch: ProspectSearchNode | null }>(PROSPECT_SEARCH_BY_ID_QUERY, {
      id: searchId
    });
    if (req !== searchReq.current) return;
    if (result.disabled) {
      setDisabled(true);
      return;
    }
    const node = result.data?.prospectSearch ?? null;
    if (!node) return;
    setSearch(node);

    if (node.status === "READY" && node.company && !isNoResultsSearch(node)) {
      const pageIndex = peoplePageIndex;
      const after = peopleAfterCursors.current[pageIndex] ?? null;
      await Promise.all([
        loadCompany(node.company.id),
        loadPeople({
          companyId: node.company.id,
          category: activeCategory,
          location: activeLocation,
          search: peopleQuery || null,
          pageIndex,
          after
        }),
        loadQuota()
      ]);
      return;
    }
    await loadQuota();
  }, [activeCategory, activeLocation, loadCompany, loadPeople, loadQuota, peoplePageIndex, peopleQuery, searchId]);

  const completedLiveRefreshes = useRef(new Set<string>());
  const syncDiscoverLiveState = useCallback(async () => {
    const targets = activeLiveTargets;
    if (targets.length === 0) return;
    const results = await Promise.all(
      targets.map((target) =>
        prospectGraphql<{ prospectSearch: DiscoverSearchLiveState | null }>(DISCOVER_SEARCH_LIVE_STATE_QUERY, {
          id: target.id
        })
      )
    );
    const states = results
      .map((result) => result.data?.prospectSearch ?? null)
      .filter((state): state is DiscoverSearchLiveState => Boolean(state));
    if (states.length === 0) return;

    const byId = new Map(states.map((state) => [state.id, state]));
    setSearch((current) => {
      const live = current ? byId.get(current.id) : null;
      return current && live
        ? { ...current, status: live.status, peopleCount: live.peopleCount, latestExpansion: live.latestExpansion }
        : current;
    });
    setCompany((current) =>
      current
        ? {
            ...current,
            searches: current.searches.map((entry) => {
              const live = byId.get(entry.id);
              return live
                ? { ...entry, status: live.status, peopleCount: live.peopleCount, latestExpansion: live.latestExpansion }
                : entry;
            })
          }
        : current
    );

    let refreshCompleted = false;
    const terminalPendingIds: string[] = [];
    for (const target of targets) {
      const live = byId.get(target.id);
      if (!live) continue;
      if (target.searchActive && !isActivelyProcessing(live.status)) {
        terminalPendingIds.push(target.id);
        const key = `search:${target.id}:${live.status}`;
        if (!completedLiveRefreshes.current.has(key)) {
          completedLiveRefreshes.current.add(key);
          refreshCompleted = true;
        }
      }
      const expansion = live.latestExpansion;
      if (
        target.expansionId &&
        expansion?.id === target.expansionId &&
        !isActiveDiscoverExpansion(expansion.status)
      ) {
        const key = `expansion:${expansion.id}:${expansion.status}`;
        if (!completedLiveRefreshes.current.has(key)) {
          completedLiveRefreshes.current.add(key);
          setExpanding(false);
          if (expansion.status === "READY") {
            refreshCompleted = true;
            if (expansion.addedCount === 0) setNoMorePeopleOpen(true);
          } else {
            setActionError("We couldn't add more people right now. Please try again.");
          }
        }
      }
    }
    if (terminalPendingIds.length > 0) {
      setPendingSearchIds((current) => current.filter((id) => !terminalPendingIds.includes(id)));
    }
    if (refreshCompleted) await refreshCompletedData();
  }, [activeLiveTargets, refreshCompletedData]);

  useDiscoverLivePolling({
    active: activeLiveTargets.length > 0,
    refresh: syncDiscoverLiveState
  });

  useEffect(() => {
    // Never carry another company's correction editors, drafts, selection, or
    // notices into this search — every route change starts from a clean slate.
    setFormatActionMode("none");
    setFormatSourceUrl("");
    setManualEmailDomain("");
    setManualEmailPattern(DEFAULT_MANUAL_PATTERN);
    setManualConfidence("HIGH");
    setActionError(null);
    setActionNotice(null);
    setSelection(createEmptyProspectSelection());
    clearPeopleTextSearch();
    setActiveLocation(null);
    setCompanySearchOpen(false);
    setCompanyRoleTitle("");
    setCompanyRoleLocation("");
    setCompanySearchNotice(null);
    setPendingSearchIds([]);
    completedLiveRefreshes.current.clear();
    setShowAddMoreDialog(false);
    setNoMorePeopleOpen(false);
    void loadDetail();
    void loadQuota();
    // Reload whenever the route's searchId changes (e.g. client-side nav).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchId]);

  useEffect(
    () => () => {
      if (peopleFilterTimer.current !== null) {
        window.clearTimeout(peopleFilterTimer.current);
      }
    },
    []
  );

  // Auto-open the detail guide once per stage when the page is settled.
  useEffect(() => {
    if (!discoverManual || manualOpen || searchLoading || notFound || reviewOpen || showAddMoreDialog || processing || noMorePeopleOpen) {
      return;
    }
    const stage = resolveDetailStage(search);
    if (!stage || autoTourStagesRef.current.has(stage)) {
      return;
    }
    autoTourStagesRef.current.add(stage);
    if (isStageComplete(stage)) {
      return;
    }
    openManualStage(stage);
  }, [
    discoverManual,
    manualOpen,
    searchLoading,
    notFound,
    reviewOpen,
    showAddMoreDialog,
    noMorePeopleOpen,
    processing,
    search,
    openManualStage,
    isStageComplete
  ]);

  const handleSelectCategory = useCallback(
    (category: PositionCategory | null) => {
      if (!company) {
        return;
      }
      setActiveCategory(category);
      peopleAfterCursors.current = [null];
      clearPeopleTextSearch();
      void loadPeople({ companyId: company.id, category, location: activeLocation, pageIndex: 0, after: null });
    },
    [activeLocation, clearPeopleTextSearch, company, loadPeople]
  );

  // Role and location filters combine: selecting a location keeps the active
  // role tab, and vice versa.
  const handleSelectLocation = useCallback(
    (location: string | null) => {
      if (!company) {
        return;
      }
      setActiveLocation(location);
      peopleAfterCursors.current = [null];
      clearPeopleTextSearch();
      void loadPeople({ companyId: company.id, category: activeCategory, location, pageIndex: 0, after: null });
    },
    [activeCategory, clearPeopleTextSearch, company, loadPeople]
  );

  const handleClearFilters = useCallback(() => {
    if (!company) {
      return;
    }
    setActiveCategory(null);
    setActiveLocation(null);
    clearPeopleTextSearch();
    peopleAfterCursors.current = [null];
    void loadPeople({ companyId: company.id, category: null, location: null, pageIndex: 0, after: null });
  }, [clearPeopleTextSearch, company, loadPeople]);

  const handlePeopleSearchChange = useCallback(
    (value: string) => {
      setPeopleFilter(value);
      if (peopleFilterTimer.current !== null) {
        window.clearTimeout(peopleFilterTimer.current);
        peopleFilterTimer.current = null;
      }

      const nextSearch = value.trim();
      if (!company || nextSearch === peopleQuery) {
        return;
      }

      // A whole-result selection cannot safely follow a narrower text search,
      // because the bulk API is scoped only by company + role. Explicit row
      // selections remain valid across result pages.
      setSelection((current) => (current.mode === "allMatching" ? createEmptyProspectSelection() : current));
      setReview(null);
      setReviewError(null);

      peopleFilterTimer.current = window.setTimeout(() => {
        peopleFilterTimer.current = null;
        setPeopleQuery(nextSearch);
        peopleAfterCursors.current = [null];
        void loadPeople({
          companyId: company.id,
          category: activeCategory,
          location: activeLocation,
          search: nextSearch || null,
          pageIndex: 0,
          after: null
        });
      }, PEOPLE_SEARCH_DEBOUNCE_MS);
    },
    [activeCategory, activeLocation, company, loadPeople, peopleQuery]
  );

  const handleClearPeopleSearch = useCallback(() => {
    clearPeopleTextSearch();
    if (!company) {
      return;
    }
    peopleAfterCursors.current = [null];
    void loadPeople({
      companyId: company.id,
      category: activeCategory,
      location: activeLocation,
      search: null,
      pageIndex: 0,
      after: null
    });
  }, [activeCategory, activeLocation, clearPeopleTextSearch, company, loadPeople]);

  const handlePeopleNext = useCallback(() => {
    if (!company || !peopleHasNext) {
      return;
    }
    const after = peopleEndCursor;
    peopleAfterCursors.current[peoplePageIndex + 1] = after;
    void loadPeople({
      companyId: company.id,
      category: activeCategory,
      location: activeLocation,
      search: peopleQuery || null,
      pageIndex: peoplePageIndex + 1,
      after
    });
  }, [activeCategory, activeLocation, company, loadPeople, peopleEndCursor, peopleHasNext, peoplePageIndex, peopleQuery]);

  const handlePeoplePrev = useCallback(() => {
    if (!company || peoplePageIndex === 0) {
      return;
    }
    const after = peopleAfterCursors.current[peoplePageIndex - 1] ?? null;
    void loadPeople({
      companyId: company.id,
      category: activeCategory,
      location: activeLocation,
      search: peopleQuery || null,
      pageIndex: peoplePageIndex - 1,
      after
    });
  }, [activeCategory, activeLocation, company, loadPeople, peoplePageIndex, peopleQuery]);

  const handleCopyEmail = useCallback(async (person: PersonNode) => {
    if (!person.inferredEmail) {
      return;
    }
    try {
      await navigator.clipboard.writeText(person.inferredEmail);
      setCopiedId(person.id);
      window.setTimeout(() => setCopiedId((current) => (current === person.id ? null : current)), 1600);
    } catch {
      setActionError("Copy is unavailable in this browser.");
    }
  }, []);

  const refreshAll = useCallback(() => {
    setActionError(null);
    setActionNotice(null);
    void loadDetail({ category: activeCategory, location: activeLocation, search: peopleQuery });
    void loadQuota();
  }, [activeCategory, activeLocation, loadDetail, loadQuota, peopleQuery]);

  const handleProcess = useCallback(async () => {
    // Guard against a double-click launching a second processing run — the
    // backend is also idempotent (idempotency key + per-fingerprint lock + quota),
    // but this keeps the UI from firing a second request at all.
    if (!search || processing || isActivelyProcessing(search.status)) {
      return;
    }
    // A fresh key per deliberate click = a new processing attempt; a browser/
    // network replay of this same request reuses the key (same attempt).
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${search.id}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setProcessing(true);
    setActionError(null);
    setActionNotice(null);
    const result = await prospectGraphql<{ processProspectSearch: { id: string; status: ProspectSearchStatus } }>(
      PROCESS_SEARCH_MUTATION,
      { id: search.id, idempotencyKey }
    );
    if (result.disabled) {
      setProcessing(false);
      setDisabled(true);
      return;
    }
    void loadQuota();
    if (result.error || !result.data) {
      setProcessing(false);
      setActionError(result.error ?? "We couldn't start the search. Please try again.");
      await loadDetail({ category: activeCategory });
      return;
    }
    const started = result.data.processProspectSearch;
    // The mutation returns the durable server stage. Commit it before dropping
    // the click flag so an active search can never flash back to Draft.
    setSearch((current) =>
      current && current.id === started.id ? { ...current, status: started.status } : current
    );
    setProcessing(false);
    if (!isActivelyProcessing(started.status)) {
      await refreshCompletedData();
    }
  }, [activeCategory, loadDetail, loadQuota, processing, refreshCompletedData, search]);

  const handleCancel = useCallback(async () => {
    if (!search) {
      return;
    }
    setActionError(null);
    const result = await prospectGraphql<{ cancelProspectSearch: { id: string } }>(CANCEL_SEARCH_MUTATION, {
      id: search.id
    });
    if (result.disabled) {
      setDisabled(true);
      return;
    }
    if (result.error) {
      setActionError(result.error);
      return;
    }
    await loadDetail({ category: activeCategory });
  }, [activeCategory, loadDetail, search]);

  // Opening only requests the in-app confirmation; the mutation runs on confirm.
  const handleDeleteCompany = useCallback((target: CompanyDetail) => {
    setDeleteCompanyError(null);
    setCompanyPendingDeletion(target);
  }, []);

  const confirmDeleteCompany = useCallback(async () => {
    const target = companyPendingDeletion;
    if (!target || deleting) {
      return;
    }
    setDeleting(true);
    setDeleteCompanyError(null);
    const result = await prospectGraphql<{ deleteCompany: boolean }>(DELETE_COMPANY_MUTATION, {
      companyId: target.id
    });
    if (result.disabled) {
      setDeleting(false);
      setCompanyPendingDeletion(null);
      setDisabled(true);
      return;
    }
    if (result.error || !result.data?.deleteCompany) {
      setDeleting(false);
      setDeleteCompanyError(DELETE_COMPANY_ERROR);
      return;
    }
    router.push("/prospects");
  }, [companyPendingDeletion, deleting, router]);

  const reloadCompanyPeople = useCallback(
    async (updatedCompany: CompanyDetail) => {
      setCompany(updatedCompany);
      peopleAfterCursors.current = [null];
      await loadPeople({
        companyId: updatedCompany.id,
        category: activeCategory,
        location: activeLocation,
        search: peopleQuery || null,
        pageIndex: 0,
        after: null
      });
    },
    [activeCategory, activeLocation, loadPeople, peopleQuery]
  );

  // The first user action only opens confirmation. No load, poll, navigation,
  // or status transition can invoke the provider-capable mutation directly.
  const handleRequestAddMore = useCallback(() => {
    setShowAddMoreDialog(true);
  }, []);

  // Extends ONE user-owned child search — the one resolved from the active role
  // tab (or explicitly chosen in the dialog). Never adds a batch to every role
  // search of the grouped company at once.
  const handleAddMore = useCallback(async (targetSearchId: string) => {
    if (
      !search ||
      (search.status !== "READY" && search.status !== "NO_RESULTS") ||
      !search.company ||
      addingMore ||
      !targetSearchId
    ) {
      return;
    }
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${targetSearchId}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    setShowAddMoreDialog(false);
    setExpanding(true);
    setActionError(null);
    setActionNotice(null);

    const result = await prospectGraphql<{ addMoreDiscoverPeople: DiscoverSearchExpansion }>(
      ADD_MORE_DISCOVER_PEOPLE_MUTATION,
      { searchId: targetSearchId, idempotencyKey }
    );
    void loadQuota();

    if (result.disabled) {
      setExpanding(false);
      setDisabled(true);
      return;
    }
    if (result.error || !result.data) {
      setExpanding(false);
      setActionError(result.error ?? "Could not add more people. Please try again.");
      return;
    }

    const expansion = result.data.addMoreDiscoverPeople;
    if (isActiveDiscoverExpansion(expansion.status)) {
      // Persist the returned durable expansion in local state before clearing
      // the click flag. The three-second loop can now poll only this search's
      // lightweight live state while the rendered People table stays untouched.
      setSearch((current) =>
        current && current.id === targetSearchId ? { ...current, latestExpansion: expansion } : current
      );
      setCompany((current) =>
        current
          ? {
              ...current,
              searches: current.searches.map((entry) =>
                entry.id === targetSearchId ? { ...entry, latestExpansion: expansion } : entry
              )
            }
          : current
      );
      setExpanding(false);
      return;
    }
    setExpanding(false);
    // Added nobody → centered dialog, and the button stays exactly where it is.
    // Exhaustion is never mirrored into visibility: re-running a dry search is a
    // free server no-op that simply re-opens this dialog.
    if (expansion.addedCount <= 0) {
      setNoMorePeopleOpen(true);
    } else {
      setActionNotice({ message: expansion.message ?? `${expansion.addedCount} new people were added.` });
    }

    // Terminal-at-response is uncommon, but follows the same single targeted
    // completion refresh as the polled path.
    await refreshCompletedData();
  }, [addingMore, loadQuota, refreshCompletedData, search]);

  // Disclosure for the "Search this company" panel. Opening is a plain toggle;
  // closing hands focus back to the header trigger so keyboard users are never
  // dropped when the panel unmounts.
  const handleToggleCompanySearch = useCallback(() => {
    setCompanySearchNotice(null);
    setCompanySearchOpen((open) => !open);
  }, []);

  const handleCloseCompanySearch = useCallback(() => {
    setCompanySearchOpen(false);
    companySearchTriggerRef.current?.focus();
  }, []);

  // "Search this company": run the SAME company again with a new role/location.
  // A duplicate role+location never reaches the backend — the client pre-check
  // answers instantly with the same copy the server would return — and the
  // server re-checks authoritatively (no quota charge, no provider call).
  const handleSearchCompany = useCallback(async () => {
    if (!company || companySearching || hasActiveSearch) {
      return;
    }
    // Validate/canonicalize before duplicate-checking. Raw partial text remains
    // editable in React state, but only a complete canonical value is sent. The
    // server repeats the same pure boundary authoritatively.
    const knownRoles = [
      ...(company.searches ?? []).flatMap((existing) => existing.requestedTitles),
      ...COMMON_ROLE_LABELS
    ];
    const knownLocations = [
      ...(company.searches ?? []).flatMap((existing) => existing.requestedLocations),
      ...COMMON_LOCATION_LABELS
    ];
    const validated = validateCompanyRoleSearchInput({
      jobTitle: companyRoleTitle,
      location: companyRoleLocation,
      knownRoles,
      knownLocations
    });
    if (!validated.ok) {
      setCompanySearchNotice({ tone: "error", field: validated.field, message: validated.message });
      return;
    }
    // Reflect safe corrections in the field immediately. If the search returns
    // no results and the panel stays open, the retry starts from the canonical
    // value rather than the original typo.
    setCompanyRoleTitle(validated.jobTitle);
    setCompanyRoleLocation(validated.location ?? "");
    const precheck = resolveCompanyRoleSearchAction({
      jobTitle: validated.jobTitle,
      location: validated.location,
      existingSearches: company.searches ?? []
    });
    if (precheck.kind === "duplicate") {
      setCompanySearchNotice({ tone: "info", message: precheck.message });
      return;
    }

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${company.id}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setCompanySearching(true);
    setCompanySearchNotice(null);
    // A previous successful add must not remain visible while this new attempt
    // is pending or after it returns NO_RESULTS.
    setActionNotice(null);
    const result = await prospectGraphql<{
      searchCompanyRole: Pick<
        ProspectSearchNode,
        "id" | "status" | "peopleCount" | "errorCode" | "errorTitle" | "errorMessage" | "retryable"
      >;
    }>(
      SEARCH_COMPANY_ROLE_MUTATION,
      {
        companyId: company.id,
        jobTitle: validated.jobTitle,
        location: validated.location,
        idempotencyKey
      }
    );
    void loadQuota();

    if (result.disabled) {
      setCompanySearching(false);
      setDisabled(true);
      return;
    }
    if (result.error || !result.data) {
      setCompanySearching(false);
      setCompanySearchNotice({
        tone: result.errorCode === "DUPLICATE_ROLE_LOCATION" ? "info" : "error",
        message: result.error ?? "We couldn't start the search. Please try again."
      });
      return;
    }
    const created = result.data.searchCompanyRole;
    if (isActivelyProcessing(created.status)) {
      // A repeat search can reuse the same ID and finish with the same outcome.
      for (const key of completedLiveRefreshes.current) {
        if (key.startsWith(`search:${created.id}:`)) completedLiveRefreshes.current.delete(key);
      }
      setPendingSearchIds((current) => (current.includes(created.id) ? current : [...current, created.id]));
      setCompanySearchOpen(false);
      setCompanyRoleTitle("");
      setCompanyRoleLocation("");
      setCompanySearching(false);
      return;
    }
    setCompanySearching(false);
    if (created.status === "FAILED") {
      setCompanySearchNotice({ tone: "info", message: COMPANY_ROLE_SEARCH_MESSAGES.duplicateFailed });
      await loadCompany(company.id);
      return;
    }
    if (isNoResultsSearch(created)) {
      // The attempt remains available for retry/history, but it did not add a
      // role group. Keep the form open and preserve both inputs so the user can
      // adjust them without retyping; the informational notice is deliberately
      // local to the panel instead of the page-level success surface.
      setCompanySearchNotice({
        tone: "info",
        message: companySearchNoResultsMessage(validated.jobTitle, validated.location)
      });
      await loadCompany(company.id);
      return;
    }
    // Success: the new role/location group now belongs to this company page.
    // The panel collapses again (space is reclaimed) and the page-level notice
    // confirms the new group.
    setCompanySearchOpen(false);
    setCompanyRoleTitle("");
    setCompanyRoleLocation("");
    setActionNotice({ message: companySearchSuccessMessage(validated.jobTitle, validated.location) });
    await loadDetail({ category: activeCategory, location: activeLocation, search: peopleQuery });
  }, [
    activeCategory,
    activeLocation,
    company,
    companyRoleLocation,
    companyRoleTitle,
    companySearching,
    hasActiveSearch,
    loadCompany,
    loadDetail,
    loadQuota,
    peopleQuery
  ]);

  // Opens/closes the source-url or manual-fix editor. Pressing the active
  // mode's button closes it; pressing the other swaps the single editor.
  const handleToggleFormatMode = useCallback(
    (requested: "source-url" | "manual-fix") => {
      if (refreshingFormat) {
        return;
      }
      setFormatActionMode((current) => resolveNextEmailFormatMode(current, requested));
    },
    [refreshingFormat]
  );

  const handleRefreshEmailFormat = useCallback(
    async (target: CompanyDetail, sourceUrl?: string | null) => {
      // Re-entry guard: one correction request at a time, never duplicated.
      if (refreshingFormat) {
        return;
      }
      setRefreshingFormat(true);
      setActionError(null);
      setActionNotice(null);
      const result = await prospectGraphql<{ refreshCompanyEmailFormat: CompanyDetail }>(
        REFRESH_COMPANY_EMAIL_FORMAT_MUTATION,
        { companyId: target.id, sourceUrl: sourceUrl?.trim() || null }
      );
      setRefreshingFormat(false);
      if (result.disabled) {
        setDisabled(true);
        return;
      }
      if (result.error || !result.data) {
        // Failure keeps the source editor open for a retry — nothing is appended.
        setActionError(result.error ?? "Could not refresh the email format.");
        return;
      }
      // Success closes the editor and refreshes the displayed evidence.
      setFormatActionMode("none");
      setFormatSourceUrl("");
      const refreshedCompany = result.data.refreshCompanyEmailFormat;
      await reloadCompanyPeople(refreshedCompany);
      const message = emailFormatDiscoveryMessage(
        refreshedCompany,
        Boolean(refreshedCompany.emailDomain && refreshedCompany.emailPattern)
      );
      if (isEmailFormatProviderFailure(refreshedCompany)) {
        setActionError(message);
      } else {
        setActionNotice({ message });
      }
    },
    [refreshingFormat, reloadCompanyPeople]
  );

  const handleDiscoverEmailFormat = useCallback(
    async (target: CompanyDetail, force = false) => {
      if (refreshingFormat) {
        return;
      }
      setRefreshingFormat(true);
      // AI refresh has no form: it closes any open editor and shows its
      // progress state in the same single editor container.
      setFormatActionMode("ai-refresh");
      setActionError(null);
      setActionNotice(null);
      const result = await prospectGraphql<{ discoverCompanyEmailFormat: CompanyDetail }>(
        DISCOVER_COMPANY_EMAIL_FORMAT_MUTATION,
        { companyId: target.id, force }
      );
      setRefreshingFormat(false);
      setFormatActionMode("none");
      if (result.disabled) {
        setDisabled(true);
        return;
      }
      if (result.error || !result.data) {
        setActionError(result.error ?? "Could not find the email format with AI.");
        return;
      }
      const discoveredCompany = result.data.discoverCompanyEmailFormat;
      await reloadCompanyPeople(discoveredCompany);
      const message = emailFormatDiscoveryMessage(
        discoveredCompany,
        Boolean(discoveredCompany.emailDomain && discoveredCompany.emailPattern)
      );
      if (isEmailFormatProviderFailure(discoveredCompany)) {
        setActionError(message);
      } else {
        setActionNotice({ message });
      }
    },
    [refreshingFormat, reloadCompanyPeople]
  );

  const handleManualEmailFormat = useCallback(
    async (target: CompanyDetail) => {
      if (refreshingFormat) {
        return;
      }
      setRefreshingFormat(true);
      setActionError(null);
      setActionNotice(null);
      const result = await prospectGraphql<{ setCompanyEmailInferenceOverride: CompanyDetail }>(
        SET_COMPANY_EMAIL_INFERENCE_OVERRIDE_MUTATION,
        {
          companyId: target.id,
          emailDomain: normalizeBusinessDomainInput(manualEmailDomain) ?? manualEmailDomain.trim(),
          emailPattern: manualEmailPattern,
          confidence: manualConfidence,
          reason: "Manual correction from prospect dashboard"
        }
      );
      setRefreshingFormat(false);
      if (result.disabled) {
        setDisabled(true);
        return;
      }
      if (result.error || !result.data) {
        // Failure keeps the manual editor open for a retry — nothing is appended.
        setActionError(result.error ?? "Could not apply the manual email format.");
        return;
      }
      setFormatActionMode("none");
      await reloadCompanyPeople(result.data.setCompanyEmailInferenceOverride);
      setActionNotice({ message: "Manual email format applied." });
    },
    [manualConfidence, manualEmailDomain, manualEmailPattern, refreshingFormat, reloadCompanyPeople]
  );

  const visiblePeople = people;
  const visibleCategories = useMemo(
    () => (company ? company.positions.filter((position) => position.peopleCount > 0) : []),
    [company]
  );
  const peopleOffset = peoplePageIndex * PEOPLE_PAGE_SIZE;
  const peoplePageCount = resolvePageCount(peopleTotal, PEOPLE_PAGE_SIZE);
  const peopleSearchPending = peopleFilter.trim() !== peopleQuery;
  const peopleSearchActive = peopleQuery.length > 0;
  // Stay expanded while explicitly open OR while a query is visible so the active
  // search text never disappears mid-read.
  const peopleSearchExpanded = peopleSearchOpen || peopleFilter.length > 0;

  // Add-more visibility depends ONLY on whether this company can be searched
  // again — never on the people currently rendered. Filters (role/location),
  // email status/confidence, invalid or inferred rows, a changed email format, a
  // reset invalid status, missing role groups, an empty filtered page: all of
  // them are invisible here on purpose. A provider that has run dry disables
  // nothing either; the request is a free no-op that answers with a dialog.
  const showAddMore =
    search !== null &&
    shouldShowAddMore({
      view: selectedView,
      status: search.status,
      canSearchAgain: canSearchCompanyAgain(company ?? search.company)
    });
  const addMoreDisabled = addMoreDisabledReason(quota, addingMore);

  // The grouped company's child searches (this user's only). Falls back to the
  // routed search so a company payload without siblings still targets itself.
  const companySearches = useMemo<AddMoreCandidateSearch[]>(() => {
    if (company?.searches && company.searches.length > 0) {
      return company.searches.map((child) => ({
        id: child.id,
        status: child.status,
        requestedTitles: child.requestedTitles,
        requestedLocations: child.requestedLocations,
        positionCategories: child.positionCategories,
        createdAt: child.createdAt
      }));
    }
    if (!search) {
      return [];
    }
    return [
      {
        id: search.id,
        status: search.status,
        requestedTitles: search.requestedTitles,
        requestedLocations: search.requestedLocations,
        positionCategories: [],
        createdAt: search.createdAt
      }
    ];
  }, [company, search]);

  // Which child search "Add 10 more" extends (or whether the user must choose).
  // An active location chip narrows the target to that location's group, so
  // viewing "Software Engineer · Canada" never extends the United States group.
  const addMoreTarget = useMemo<AddMoreTarget>(
    () => {
      if (search && isNoResultsSearch(search)) {
        const current = companySearches.find((candidate) => candidate.id === search.id);
        return current ? { kind: "search", search: current } : { kind: "none" };
      }
      return resolveAddMoreTarget({
        activeCategory,
        activeLocationKey: activeLocation,
        searches: companySearches,
        currentSearchId: search?.id ?? ""
      });
    },
    [activeCategory, activeLocation, companySearches, search]
  );

  // Location chips: distinct requested locations across this company's READY
  // searches that actually own people (canonically deduped — never two chips
  // for one location). Use the full nodes here because the Add-more projection
  // above intentionally omits peopleCount.
  const locationOptions = useMemo<LocationFilterOption[]>(
    () => buildLocationFilterOptions(company?.searches ?? (search ? [search] : [])),
    [company?.searches, search]
  );
  const filtersActive = activeCategory !== null || activeLocation !== null;

  const selectionScope = useMemo(
    () =>
      buildProspectSelectionScope({
        companyId: company?.id ?? "",
        positionCategory: activeCategory,
        location: activeLocation,
        search: peopleQuery
      }),
    [activeCategory, activeLocation, company?.id, peopleQuery]
  );
  const allMatchingSelected = selection.mode === "allMatching" && scopeMatchesSelection(selection, selectionScope);
  const selectionScopeTotal = allMatchingSelected ? peopleTotal : 0;
  const selectedCount = getProspectSelectionCount(selection, selectionScopeTotal);
  const selectedPageIds = useMemo(() => visiblePeople.map((person) => person.id), [visiblePeople]);
  const pageSelectionState = getPageSelectionState(selection, selectedPageIds, selectionScope);
  const selectedPageCount = selectedPageIds.filter((id) => isProspectSelected(selection, id, selectionScope)).length;
  const canSelectAllMatching = Boolean(
    company &&
      selection.mode !== "allMatching" &&
      peopleTotal > selectedPageCount &&
      selectedPageIds.length > 0 &&
      pageSelectionState === "checked"
  );

  // ALL_MATCHING is immutable to the scope in which the user chose it. A role,
  // location, or debounced text-search change clears the old selection instead
  // of letting it appear to select a different hidden result set.
  useEffect(() => {
    if (selection.mode !== "allMatching" || scopeMatchesSelection(selection, selectionScope)) {
      return;
    }
    setSelection(createEmptyProspectSelection());
    setReview(null);
    setReviewError(null);
  }, [selection, selectionScope]);

  const buildCurrentSelectionInput = useCallback((): ProspectSelectionInput | null => {
    if (!company) {
      return null;
    }
    return buildProspectSelectionInput(selection, company.id);
  }, [company, selection]);

  const clearSelection = useCallback(() => {
    setSelection(createEmptyProspectSelection());
    setReview(null);
    setReviewError(null);
  }, []);

  const handleTogglePersonSelection = useCallback(
    (personId: string) => {
      setSelection((current) => toggleProspectSelection(current, personId, selectionScope));
    },
    [selectionScope]
  );

  const handleTogglePageSelection = useCallback(() => {
    setSelection((current) => togglePageProspectSelection(current, selectedPageIds, selectionScope));
  }, [selectedPageIds, selectionScope]);

  const handleSelectAllMatching = useCallback(() => {
    if (!company) {
      return;
    }
    setSelection(selectAllMatchingProspects(selectionScope));
  }, [company, selectionScope]);

  const openReviewDialog = useCallback(
    async (intent: ReviewIntent) => {
      const input = buildCurrentSelectionInput();
      if (!input) {
        setActionError("Select at least one prospect first.");
        return;
      }
      setReviewIntent(intent);
      setReviewOpen(true);
      setReviewLoading(true);
      setReview(null);
      setReviewError(null);
      const result = await prospectGraphql<{ reviewProspectSelection: ProspectSelectionReview }>(
        REVIEW_PROSPECT_SELECTION_MUTATION,
        { input }
      );
      setReviewLoading(false);
      if (result.disabled) {
        setDisabled(true);
        setReviewOpen(false);
        return;
      }
      if (result.error || !result.data) {
        setReviewError(result.error ?? "Could not review the selected prospects.");
        return;
      }
      setReview(result.data.reviewProspectSelection);
    },
    [buildCurrentSelectionInput]
  );

  const triggerDownload = useCallback((downloadUrl: string, fileName: string) => {
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, []);

  const handleDownloadSelected = useCallback(async () => {
    const input = buildCurrentSelectionInput();
    if (!input || preparingExport || creatingImport) {
      return;
    }
    setPreparingExport(true);
    setReviewError(null);
    const result = await prospectGraphql<{ prepareProspectExport: PreparedProspectExport }>(
      PREPARE_PROSPECT_EXPORT_MUTATION,
      { input }
    );
    setPreparingExport(false);
    if (result.disabled) {
      setDisabled(true);
      setReviewOpen(false);
      return;
    }
    if (result.error || !result.data) {
      setReviewError(result.error ?? "Could not prepare the Excel file.");
      return;
    }
    const exportResult = result.data.prepareProspectExport;
    setReview(exportResult.review);
    setReviewOpen(false);
    triggerDownload(exportResult.downloadUrl, exportResult.fileName);
    setActionNotice({ message: `${exportResult.review.exportableCount} prospects are downloading as an Excel file.` });
  }, [buildCurrentSelectionInput, creatingImport, preparingExport, triggerDownload]);

  const handleCreateImport = useCallback(async () => {
    const input = buildCurrentSelectionInput();
    if (!input || preparingExport || creatingImport) {
      return;
    }
    setCreatingImport(true);
    setReviewError(null);
    const result = await prospectGraphql<{ createProspectImport: ProspectImportResult }>(
      CREATE_PROSPECT_IMPORT_MUTATION,
      { input }
    );
    setCreatingImport(false);
    if (result.disabled) {
      setDisabled(true);
      setReviewOpen(false);
      return;
    }
    if (result.error || !result.data) {
      setReviewError(result.error ?? "The selected contacts could not be prepared for import. Please try again.");
      return;
    }
    const importResult = result.data.createProspectImport;
    if (!importResult.importId?.trim()) {
      setReviewError("The import was created but its id was missing, so field mapping could not open. Check the Imports page.");
      return;
    }
    setReview(importResult.review);
    setReviewOpen(false);
    clearSelection();
    router.push(`/imports?pendingImportId=${encodeURIComponent(importResult.importId)}&step=map`);
  }, [buildCurrentSelectionInput, clearSelection, creatingImport, preparingExport, router]);

  // ---- Render -------------------------------------------------------------

  if (disabled) {
    return (
      <div className={styles.page}>
        <DisabledState />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={styles.page}>
        <EmptyState
          icon={<Building2 aria-hidden="true" />}
          title="This Discover search is no longer available."
          body="It may have been deleted, or the link is no longer valid."
          action={
            <Link href="/prospects" className={styles.primaryButton}>
              <ArrowLeft aria-hidden="true" />
              <span>Back to Discover</span>
            </Link>
          }
        />
      </div>
    );
  }

  if (searchLoading && !search) {
    return (
      <div className={styles.page}>
        <DetailSkeleton />
      </div>
    );
  }

  if (!search) {
    return <div className={styles.page} />;
  }

  // Grouped header: distinct roles from this user's people-backed READY searches
  // for the company (one Walmart page covers Software Engineer + Recruiter).
  // Unsuccessful attempts remain retryable/history-visible but do not contribute
  // labels. The people count is the company query's unique union of allocations.
  const groupedRoles = company ? groupedRoleLabels(company.searches ?? []) : [];
  const roleLabel =
    groupedRoles.length > 0
      ? groupedRoles.join(", ")
      : search.requestedTitles.length > 0
        ? search.requestedTitles.map((title) => titleCaseLabel(title)).join(", ")
        : "Any role";
  const locationLabel = search.requestedLocations[0] ? titleCaseLabel(search.requestedLocations[0]) : "Any location";
  const headerPeopleCount = company?.peopleCount ?? search.peopleCount;
  const missedSearch = selectedView === "ready" && !hasActiveSearch
    ? latestCompanySearchMiss(company?.searches ?? [])
    : null;
  const headerBadge = hasActiveSearch || activeExpansion ? groupStatusBadge(["PROCESSING"]) : discoverSearchStatusBadge(search);
  const detailStage = resolveDetailStage(search);

  return (
    <div className={styles.page}>
      <header
        className={styles.detailHeader}
        data-discover-tour="detail-header"
        data-discover-detail-stage={detailStage ?? "none"}
      >
        <div className={styles.detailHeaderIdentity}>
          <div className={styles.headerCompanyIcon} aria-hidden="true">
            <Building2 />
          </div>
          <div className={styles.detailHeaderCopy}>
            <p className={styles.eyebrow}>
              <Users aria-hidden="true" /> Search
            </p>
            <h1 className={styles.detailHeaderTitle}>{search.company?.name ?? search.requestedCompany}</h1>
            <p className={styles.subtitle}>
              {roleLabel} · {locationLabel}
            </p>
            <div className={styles.detailHeaderMeta}>
              {/* A missed role has its own card. Don't label the older saved search Ready above it. */}
              {!missedSearch && <BadgePill badge={headerBadge} />}
              <span className={styles.detailHeaderMetaItem}>
                <Users aria-hidden="true" /> {headerPeopleCount} {headerPeopleCount === 1 ? "person" : "people"}
              </span>
              <span className={styles.detailHeaderMetaItem}>
                {(selectedView === "ready" || selectedView === "no-results") && search.completedAt
                  ? `Completed ${formatDateTime(search.completedAt)}`
                  : `Created ${formatDateTime(search.createdAt)}`}
              </span>
              {company?.officialWebsite && (
                <a
                  className={styles.detailHeaderLink}
                  href={company.officialWebsite}
                  target={EXTERNAL_LINK_TARGET}
                  rel={EXTERNAL_LINK_REL}
                >
                  {company.officialWebsiteDomain ?? company.officialDomain ?? "Website"}{" "}
                  <ExternalLink aria-hidden="true" />
                </a>
              )}
              {company?.linkedinUrl && (
                <a
                  className={styles.detailHeaderLink}
                  href={company.linkedinUrl}
                  target={EXTERNAL_LINK_TARGET}
                  rel={EXTERNAL_LINK_REL}
                >
                  LinkedIn <ExternalLink aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
        <div className={styles.headerActions}>
          {/* Compact "2/4" chip — the full sentence lives in its aria-label
              and hover/focus helper card, so the action row stays quiet. */}
          <QuotaStatChip quota={quota} />
          {selectedView === "ready" && company && (
            <span className={styles.companySearchTriggerWrap}>
              <button
                type="button"
                ref={companySearchTriggerRef}
                className={`${styles.companySearchTrigger} ${companySearchOpen ? styles.companySearchTriggerOpen : ""}`}
                onClick={handleToggleCompanySearch}
                aria-expanded={companySearchOpen}
                aria-controls={COMPANY_SEARCH_PANEL_ID}
                aria-label={COMPANY_SEARCH_TITLE}
                data-discover-tour="company-search"
                disabled={hasActiveSearch}
              >
                {hasActiveSearch ? (
                  <LoaderCircle className={`${styles.companySearchTriggerIcon} ${styles.spin}`} aria-hidden="true" />
                ) : (
                  <Search className={styles.companySearchTriggerIcon} aria-hidden="true" />
                )}
                {/* Hidden at rest (icon-only); slides in on hover/focus/open. */}
                <span className={styles.companySearchTriggerLabel}>
                  {hasActiveSearch ? COMPANY_SEARCH_LOADING_LABEL : COMPANY_SEARCH_TRIGGER_LABEL}
                </span>
              </button>
              {/* Decorative helper card — the button's aria-label carries the
                  real accessible name, so this stays aria-hidden. */}
              <span className={styles.companySearchTooltip} aria-hidden="true">
                <strong>{COMPANY_SEARCH_TOOLTIP_TITLE}</strong>
                <span>{COMPANY_SEARCH_TOOLTIP_BODY}</span>
              </span>
            </span>
          )}
          {selectedView === "ready" && company && (
            <button
              type="button"
              className={styles.dangerGhostButton}
              onClick={() => handleDeleteCompany(company)}
              disabled={deleting}
              title="Delete this company and its saved results"
              data-discover-tour="delete-search"
            >
              {deleting ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : <Trash2 aria-hidden="true" />}
              <span>Delete</span>
            </button>
          )}
        </div>
      </header>

      {actionError && (
        <div className={`${styles.inlineAlert} ${styles.inlineAlertError}`} role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{actionError}</span>
          <CircularCloseButton compact label="Dismiss" onClick={() => setActionError(null)} />
        </div>
      )}
      {actionNotice && (
        <div className={styles.inlineAlert} role="status">
          <Sparkles aria-hidden="true" />
          <span>
            {actionNotice.message}
            {actionNotice.href && actionNotice.label ? (
              <>
                {" "}
                <a href={actionNotice.href} className={styles.inlineAlertLink}>
                  {actionNotice.label}
                </a>
              </>
            ) : null}
          </span>
          <CircularCloseButton compact label="Dismiss" onClick={() => setActionNotice(null)} />
        </div>
      )}

      {(selectedView === "processing" ||
        selectedView === "canceled" ||
        selectedView === "failed" ||
        selectedView === "no-results") && (
        <StatusCard
          search={search}
          quota={quota}
          processing={selectedView === "no-results" ? addingMore : processing}
          onProcess={selectedView === "no-results" ? handleRequestAddMore : handleProcess}
          onCancel={handleCancel}
        />
      )}

      {selectedView === "ready" && (
        <>
          {/* "Search this company" modal — mounted only while open, so the
              closed page never spends space on the form. It renders as a
              compact centered dialog over the page, opened from the header
              trigger. */}
          {company && companySearchOpen && (
            <SearchCompanyCard
              panelId={COMPANY_SEARCH_PANEL_ID}
              companyId={company.id}
              quota={quota}
              jobTitle={companyRoleTitle}
              location={companyRoleLocation}
              searching={companySearching}
              notice={companySearchNotice}
              onJobTitleChange={(value) => {
                setCompanyRoleTitle(value);
                if (companySearchNotice && companySearchNotice.field !== "LOCATION") {
                  setCompanySearchNotice(null);
                }
              }}
              onLocationChange={(value) => {
                setCompanyRoleLocation(value);
                if (companySearchNotice && companySearchNotice.field !== "ROLE") {
                  setCompanySearchNotice(null);
                }
              }}
              onSubmit={handleSearchCompany}
              onClose={handleCloseCompanySearch}
            />
          )}

          {missedSearch && (
            <CompanySearchMissCard
              attempt={missedSearch}
              onSearch={() => {
                setCompanyRoleTitle(missedSearch.requestedTitles[0] ?? "");
                setCompanyRoleLocation(missedSearch.requestedLocations[0] ?? "");
                handleToggleCompanySearch();
              }}
            />
          )}

          <ResultsQualityCard company={company} loading={companyLoading} />

          <EmailFormatPanel
            company={company}
            loading={companyLoading}
            refreshingFormat={Boolean(company && refreshingFormat)}
            actionMode={formatActionMode}
            formatSourceUrl={formatSourceUrl}
            manualEmailDomain={manualEmailDomain}
            manualEmailPattern={manualEmailPattern}
            manualConfidence={manualConfidence}
            onFormatSourceUrlChange={setFormatSourceUrl}
            onSelectMode={handleToggleFormatMode}
            onCloseEditor={() => setFormatActionMode("none")}
            onManualEmailDomainChange={setManualEmailDomain}
            onManualEmailPatternChange={setManualEmailPattern}
            onManualConfidenceChange={setManualConfidence}
            onRefreshEmailFormat={handleRefreshEmailFormat}
            onDiscoverEmailFormat={handleDiscoverEmailFormat}
            onManualEmailFormat={handleManualEmailFormat}
          />

          {company && (
            <div
              className={`card ${styles.peopleSection} ${
                selectedCount > 0 ? styles.peopleSectionWithSelectionDock : ""
              }`}
            >
              <div className={`${styles.panelHeader} ${styles.peoplePanelHeader}`}>
                <div>
                  <h2 className={styles.panelTitle}>People</h2>
                  <p className={styles.panelSubtitle}>
                    {visibleCategories.length > 0
                      ? `${visibleCategories.length} role ${visibleCategories.length === 1 ? "group" : "groups"} · ${PEOPLE_PAGE_SIZE} per page`
                      : `${PEOPLE_PAGE_SIZE} per page`}
                  </p>
                </div>

                <div className={styles.peopleHeaderActions}>
                  <div
                    className={`${styles.peopleSearchDock} ${
                      peopleSearchExpanded ? styles.peopleSearchExpanded : ""
                    }`}
                    data-discover-tour="people-filter"
                  >
                    {!peopleSearchExpanded ? (
                      <button
                        type="button"
                        className={styles.peopleSearchTrigger}
                        aria-label="Search all people"
                        onClick={() => setPeopleSearchOpen(true)}
                      >
                        <Search aria-hidden="true" />
                      </button>
                    ) : (
                      <div className={styles.peopleSearchPill} role="search">
                        <span className={styles.peopleSearchIcon} aria-hidden="true">
                          {peopleSearchPending ? (
                            <LoaderCircle className={styles.spin} />
                          ) : (
                            <Search />
                          )}
                        </span>
                        <input
                          className={styles.peopleSearchInput}
                          type="search"
                          value={peopleFilter}
                          placeholder="Search name, title, email, or location"
                          onChange={(event) => handlePeopleSearchChange(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key !== "Escape") {
                              return;
                            }
                            if (peopleFilter) {
                              handleClearPeopleSearch();
                            }
                            setPeopleSearchOpen(false);
                            event.currentTarget.blur();
                          }}
                          aria-label="Search all people"
                          maxLength={200}
                          autoFocus
                        />
                        <button
                          type="button"
                          className={styles.peopleSearchClose}
                          aria-label="Clear and close people search"
                          onClick={() => {
                            if (peopleFilter) {
                              handleClearPeopleSearch();
                            }
                            setPeopleSearchOpen(false);
                          }}
                        >
                          <X aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {showAddMore && (
                    <span className={styles.addMoreButtonWrap}>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        data-discover-tour="add-more-people"
                        onClick={handleRequestAddMore}
                        disabled={addMoreDisabled !== null}
                        title={addMoreDisabled ?? undefined}
                        aria-label={addingMore ? ADD_MORE_LOADING_LABEL : ADD_MORE_PEOPLE_LABEL}
                        aria-describedby={addMoreDisabled === null ? "discover-add-more-tooltip" : undefined}
                      >
                        {addingMore ? (
                          <LoaderCircle className={styles.spin} aria-hidden="true" />
                        ) : (
                          <UserPlus aria-hidden="true" />
                        )}
                        <span>{addingMore ? ADD_MORE_LOADING_LABEL : ADD_MORE_PEOPLE_BUTTON_LABEL}</span>
                      </button>
                      {addMoreDisabled === null && (
                        <span id="discover-add-more-tooltip" role="tooltip" className={styles.addMoreButtonTooltip}>
                          {ADD_MORE_PEOPLE_TOOLTIP}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>

              {/* Quiet, compact filter bar. Each control is ONE pill — a muted
                  inline label plus a native <select> with the browser chrome
                  stripped — so any number of role groups or locations stays
                  scannable without a chip wall or a shouty toolbar heading. */}
              <div className={styles.peopleFilterBar} data-discover-tour="role-filters">
                <label
                  className={`${styles.peopleFilterControl} ${
                    activeCategory !== null ? styles.peopleFilterControlActive : ""
                  }`}
                >
                  <span className={styles.peopleFilterPrefix}>Role</span>
                  <span className={styles.peopleFilterValue} aria-hidden="true">
                    {activeCategory === null
                      ? ALL_ROLES_LABEL
                      : visibleCategories.find((position) => position.category === activeCategory)?.displayName ??
                        ALL_ROLES_LABEL}
                  </span>
                  <select
                    className={styles.peopleFilterSelect}
                    aria-label="Filter by role"
                    value={activeCategory ?? ALL_ROLES_VALUE}
                    onChange={(event) => {
                      const value = event.target.value;
                      handleSelectCategory(value === ALL_ROLES_VALUE ? null : (value as PositionCategory));
                    }}
                  >
                    <option value={ALL_ROLES_VALUE}>{ALL_ROLES_LABEL}</option>
                    {visibleCategories.map((position) => (
                      <option key={position.id} value={position.category}>
                        {position.displayName}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className={styles.peopleFilterChevron} aria-hidden="true" />
                </label>

                {locationOptions.length > 0 && (
                  <label
                    className={`${styles.peopleFilterControl} ${
                      activeLocation !== null ? styles.peopleFilterControlActive : ""
                    }`}
                    data-discover-tour="location-filters"
                  >
                    <span className={styles.peopleFilterPrefix}>Location</span>
                    <span className={styles.peopleFilterValue} aria-hidden="true">
                      {activeLocation === null
                        ? ALL_LOCATIONS_LABEL
                        : locationOptions.find((option) => option.key === activeLocation)?.label ?? ALL_LOCATIONS_LABEL}
                    </span>
                    <select
                      className={styles.peopleFilterSelect}
                      aria-label="Filter by location"
                      value={activeLocation ?? ALL_LOCATIONS_VALUE}
                      onChange={(event) => {
                        const value = event.target.value;
                        handleSelectLocation(value === ALL_LOCATIONS_VALUE ? null : value);
                      }}
                    >
                      <option value={ALL_LOCATIONS_VALUE}>{ALL_LOCATIONS_LABEL}</option>
                      {locationOptions.map((option) => (
                        <option key={option.key || "__any_location"} value={option.key}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className={styles.peopleFilterChevron} aria-hidden="true" />
                  </label>
                )}

                {filtersActive && (
                  <button
                    type="button"
                    className={styles.peopleFilterClear}
                    onClick={handleClearFilters}
                    aria-label={CLEAR_FILTERS_LABEL}
                  >
                    <X aria-hidden="true" />
                    <span>{CLEAR_FILTERS_LABEL}</span>
                  </button>
                )}
              </div>

              <FloatingSelectionDock
                selectedCount={selectedCount}
                selectAllTotal={canSelectAllMatching ? peopleTotal : null}
                preparingExport={preparingExport}
                creatingImport={creatingImport}
                onDownload={() => openReviewDialog("download")}
                onImport={() => openReviewDialog("import")}
                onClear={clearSelection}
                onSelectAll={handleSelectAllMatching}
              />

              <div className={styles.peopleTableShell} data-discover-tour="people-table">
                <PeopleTable
                  companyName={company?.name ?? search.requestedCompany}
                  people={visiblePeople}
                  loading={peopleLoading || peopleSearchPending}
                  error={peopleError}
                  copiedId={copiedId}
                  pageSelectionState={pageSelectionState}
                  selectionScope={selectionScope}
                  selection={selection}
                  filtersActive={filtersActive}
                  searchActive={peopleSearchActive}
                  onClearFilters={handleClearFilters}
                  onClearSearch={handleClearPeopleSearch}
                  onTogglePage={handleTogglePageSelection}
                  onTogglePerson={handleTogglePersonSelection}
                  onCopy={handleCopyEmail}
                />
              </div>

              <div className={styles.paginationRow} data-discover-tour="people-pagination">
                <span className={styles.peopleShowing}>
                  {formatShowingLabel({ offset: peopleOffset, pageCount: people.length, totalCount: peopleTotal })}
                </span>
                <div className={styles.pager}>
                  <button
                    type="button"
                    className={styles.pagerButton}
                    onClick={handlePeoplePrev}
                    disabled={peoplePageIndex === 0 || peopleLoading || peopleSearchPending}
                    aria-label="Previous page"
                    title="Previous page"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <span className={styles.pageInfo}>
                    {formatPageLabel({ pageIndex: peoplePageIndex, pageCount: peoplePageCount })}
                  </span>
                  <button
                    type="button"
                    className={styles.pagerButton}
                    onClick={handlePeopleNext}
                    disabled={!peopleHasNext || peopleLoading || peopleSearchPending}
                    aria-label="Next page"
                    title="Next page"
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <ProspectReviewDialog
        open={reviewOpen}
        intent={reviewIntent}
        review={review}
        loading={reviewLoading}
        error={reviewError}
        preparingExport={preparingExport}
        creatingImport={creatingImport}
        onClose={() => {
          if (!preparingExport && !creatingImport) {
            setReviewOpen(false);
          }
        }}
        onDownload={handleDownloadSelected}
        onImport={handleCreateImport}
      />
      <AddMorePeopleDialog
        open={showAddMoreDialog}
        peopleCount={company?.peopleCount ?? search.peopleCount ?? 0}
        quota={quota}
        expanding={addingMore}
        target={addMoreTarget}
        onConfirm={handleAddMore}
        onClose={() => setShowAddMoreDialog(false)}
      />
      <NoMorePeopleDialog open={noMorePeopleOpen} onClose={() => setNoMorePeopleOpen(false)} />
      <AppConfirmDialog
        open={companyPendingDeletion !== null}
        title="Delete this company?"
        description={
          companyPendingDeletion
            ? `Deleting “${companyPendingDeletion.name}” will remove the company, its inferred people, and related searches. This action cannot be undone.`
            : null
        }
        confirmLabel="Delete company"
        loadingLabel="Deleting…"
        destructive
        loading={deleting}
        error={deleteCompanyError}
        onConfirm={() => void confirmDeleteCompany()}
        onCancel={() => {
          if (!deleting) {
            setCompanyPendingDeletion(null);
            setDeleteCompanyError(null);
          }
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail sub-components
// ---------------------------------------------------------------------------

// Tone → CSS class for the quality stats, bar segments, and legend swatches.
const QUALITY_TONE_CLASS: Record<QualitySegmentTone, string> = {
  verified: styles.qualityToneVerified,
  high: styles.qualityToneHigh,
  medium: styles.qualityToneMedium,
  review: styles.qualityToneReview,
  unavailable: styles.qualityToneUnavailable,
  invalid: styles.qualityToneInvalid,
  suppressed: styles.qualityToneSuppressed,
  unsubscribed: styles.qualityToneUnsubscribed
};

function ResultsQualityCard({ company, loading }: { company: CompanyDetail | null; loading: boolean }) {
  if (loading && !company) {
    return (
      <div className={`card ${styles.qualityCard}`} data-discover-tour="quality-summary">
        <div className={styles.skeletonLine} style={{ width: "30%" }} />
        <div className={styles.skeletonLine} style={{ width: "100%" }} />
        <div className={styles.skeletonLine} style={{ width: "55%" }} />
      </div>
    );
  }
  if (!company) {
    return null;
  }
  const summary = deriveDiscoverQualitySummary(company.emailStatusCounts);
  const segments = buildQualitySegments(company.emailStatusCounts);
  const description = describeQualitySummary(summary);
  const usablePercent = qualityPercent(summary.usable, summary.total);

  const stats: Array<{ key: string; label: string; value: number; hint: string; tone?: QualitySegmentTone }> = [
    { key: "total", label: "People found", value: summary.total, hint: "Everyone attached to this search." },
    {
      key: "usable",
      label: "Usable",
      value: summary.usable,
      hint: "Have an inferred or verified address and are eligible for export and Imports.",
      tone: "high"
    },
    {
      key: "review",
      label: "Needs review",
      value: summary.needsReview,
      hint: "Low-confidence addresses — counted in usable, review them before outreach.",
      tone: "review"
    },
    {
      key: "unavailable",
      label: "Unavailable",
      value: summary.unavailable,
      hint: "No address could be inferred. These are skipped during export and Imports.",
      tone: "unavailable"
    },
    {
      key: "invalid",
      label: "Invalid",
      value: summary.invalid,
      hint: "Address not found or failed validation. These contacts are skipped during sending, export, and Imports.",
      tone: "invalid"
    },
    // Excluded-by-choice categories appear only when present, so the strip
    // stays compact in the common case. Unsubscribed is never labelled Failed.
    ...(summary.suppressed > 0
      ? [
          {
            key: "suppressed",
            label: "Suppressed",
            value: summary.suppressed,
            hint: "Explicitly excluded from outreach.",
            tone: "suppressed" as QualitySegmentTone
          }
        ]
      : []),
    ...(summary.unsubscribed > 0
      ? [
          {
            key: "unsubscribed",
            label: "Unsubscribed",
            value: summary.unsubscribed,
            hint: "Opted out of outreach — excluded, but not a delivery failure.",
            tone: "unsubscribed" as QualitySegmentTone
          }
        ]
      : [])
  ];

  return (
    <section className={`card ${styles.qualityCard}`} data-discover-tour="quality-summary" aria-label="Results quality">
      <div className={styles.qualityHead}>
        <div>
          <h2 className={styles.panelTitle}>Results quality</h2>
          <p className={styles.panelSubtitle}>How much of this search is ready for outreach.</p>
        </div>
        {summary.total > 0 && (
          <span className={styles.qualityHeadline} title={description}>
            <strong className={styles.qualityHeadlineValue}>{usablePercent}%</strong> usable
          </span>
        )}
      </div>

      <dl className={styles.qualityStats}>
        {stats.map((stat) => (
          <div key={stat.key} className={styles.qualityStat} title={stat.hint}>
            <dt className={styles.qualityStatLabel}>
              {stat.tone && (
                <span className={`${styles.qualityDot} ${QUALITY_TONE_CLASS[stat.tone]}`} aria-hidden="true" />
              )}
              {stat.label}
            </dt>
            <dd className={styles.qualityStatValue}>{stat.value}</dd>
          </div>
        ))}
      </dl>

      {segments.length > 0 ? (
        <div className={styles.qualityBreakdown} data-discover-tour="quality-breakdown">
          <div className={styles.qualityBarTrack} role="img" aria-label={`Email quality distribution: ${description}`}>
            {segments.map((segment) => (
              <span
                key={segment.status}
                className={`${styles.qualitySegment} ${QUALITY_TONE_CLASS[segment.tone]}`}
                style={{ width: `${segment.share}%` }}
                title={`${segment.label}: ${segment.count} (${segment.percent}%)`}
              />
            ))}
          </div>
          <ul className={styles.qualityLegend}>
            {segments.map((segment) => (
              <li key={segment.status} className={styles.qualityLegendItem}>
                <span className={`${styles.qualityDot} ${QUALITY_TONE_CLASS[segment.tone]}`} aria-hidden="true" />
                <span>{segment.label}</span>
                <span className={styles.qualityLegendCount}>
                  {segment.count} · {segment.percent}%
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.qualityCaption}>
            {summary.usable === 0 ? `No usable emails were generated for this result. ${description}` : description}
          </p>
        </div>
      ) : (
        <p className={styles.qualityEmpty} data-discover-tour="quality-breakdown">
          Email-quality information will appear when people are added to this search.
        </p>
      )}
    </section>
  );
}

const CONFIDENCE_TICKS: Record<ConfidenceLevel, number> = { HIGH: 3, MEDIUM: 2, LOW: 1, UNAVAILABLE: 0 };

function ConfidenceIndicator({ level }: { level: ConfidenceLevel }) {
  const badge = confidenceBadge(level);
  const ticks = CONFIDENCE_TICKS[level] ?? 0;
  return (
    <span className={styles.confidenceIndicator}>
      <span className={styles.formatConfidenceLabel} data-confidence={level} title={badge.hint}>{badge.label}</span>
      <span className={styles.confidenceTicks} aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span key={index} className={`${styles.confidenceTick} ${index < ticks ? styles.confidenceTickOn : ""}`} />
        ))}
      </span>
    </span>
  );
}

function emailFormatDiscoveryMessage(company: CompanyDetail, hasEmailFormat: boolean): string {
  if (company.emailFormatDiscoveryStatus === "FOUND") {
    return "Email format discovered successfully from public evidence. Generated addresses remain inferred.";
  }
  switch (company.emailFormatDiscoveryStatus) {
    case "NO_EVIDENCE":
      return "No public email-format evidence was found.";
    case "NOT_CONFIGURED":
      return "AI email-format discovery is not configured.";
    case "AUTH_ERROR":
      return "The AI provider rejected the email-format request.";
    case "RATE_LIMITED":
      return "The AI provider is temporarily rate-limited. Email-format discovery will be retried.";
    case "NETWORK_ERROR":
      return "The AI provider could not be reached. Email-format discovery will be retried.";
    case "INVALID_SOURCE_URL":
      return "Enter a valid public http or https source URL.";
    case "BLOCKED_SOURCE_URL":
      return "That source URL is blocked because it resolves to a local or private address.";
    case "SOURCE_FETCH_ERROR":
      return "The public source could not be retrieved. Check the URL and try again.";
    case "SOURCE_PARSER_ERROR":
      return "The public source was retrieved but could not be parsed safely.";
    case "BAD_PROVIDER_RESPONSE":
      return "The AI provider returned an unusable response. Email-format discovery will be retried.";
    case "PARSER_REJECTED_RESPONSE":
      return "The provider response could not be parsed safely. Email-format discovery will be retried.";
    default:
      return hasEmailFormat
        ? "Email format discovered successfully from public evidence. Generated addresses remain inferred."
        : "Email-format discovery has not completed yet.";
  }
}

function isEmailFormatProviderFailure(company: CompanyDetail): boolean {
  return !["NOT_ATTEMPTED", "FOUND", "NO_EVIDENCE"].includes(company.emailFormatDiscoveryStatus);
}

export function EmailFormatPanel({
  company,
  loading,
  refreshingFormat,
  actionMode,
  formatSourceUrl,
  manualEmailDomain,
  manualEmailPattern,
  manualConfidence,
  onFormatSourceUrlChange,
  onSelectMode,
  onCloseEditor,
  onManualEmailDomainChange,
  onManualEmailPatternChange,
  onManualConfidenceChange,
  onRefreshEmailFormat,
  onDiscoverEmailFormat,
  onManualEmailFormat
}: {
  company: CompanyDetail | null;
  loading: boolean;
  refreshingFormat: boolean;
  actionMode: EmailFormatActionMode;
  formatSourceUrl: string;
  manualEmailDomain: string;
  manualEmailPattern: string;
  manualConfidence: ConfidenceLevel;
  onFormatSourceUrlChange: (value: string) => void;
  onSelectMode: (mode: "source-url" | "manual-fix") => void;
  onCloseEditor: () => void;
  onManualEmailDomainChange: (value: string) => void;
  onManualEmailPatternChange: (value: string) => void;
  onManualConfidenceChange: (value: ConfidenceLevel) => void;
  onRefreshEmailFormat: (company: CompanyDetail, sourceUrl?: string | null) => void;
  onDiscoverEmailFormat: (company: CompanyDetail, force?: boolean) => void;
  onManualEmailFormat: (company: CompanyDetail) => void;
}) {
  if (loading && !company) {
    return (
      <div className={`card ${styles.companyCard}`}>
        <div className={styles.skeletonLine} style={{ width: "40%" }} />
        <div className={styles.skeletonLine} style={{ width: "70%" }} />
      </div>
    );
  }
  if (!company) {
    return null;
  }
  const websiteDomain = company.officialWebsiteDomain ?? company.officialDomain;
  const domainDiffers = Boolean(websiteDomain && company.emailDomain && websiteDomain !== company.emailDomain);
  const firstDomainEvidence =
    company.emailDomainEvidence.find((row) => row.emailDomain === company.emailDomain) ??
    company.emailDomainEvidence[0] ??
    null;
  const firstPatternEvidence =
    company.patternEvidence.find(
      (row) =>
        row.pattern === company.emailPattern &&
        (!company.emailDomain || !row.emailDomain || row.emailDomain === company.emailDomain)
    ) ??
    company.patternEvidence[0] ??
    null;
  const hasEmailFormat = Boolean(company.emailDomain && company.emailPattern);
  // Email confidence tracks the Results quality card: it is derived from the
  // usable share of the SAME per-status counts (80%+ High, 50–79% Medium,
  // below Low), so a format whose generated addresses mostly failed can never
  // keep advertising High. Pattern confidence stays the discovery-evidence
  // level on purpose.
  const emailConfidence = emailConfidenceFromUsableRate(deriveDiscoverQualitySummary(company.emailStatusCounts));
  const discoveryMessage = emailFormatDiscoveryMessage(company, hasEmailFormat);
  const evidenceSummary = emailFormatEvidenceSummary({
    emailFormatReason: company.emailFormatReason,
    emailDomainConfidence: company.emailDomainConfidence,
    patternConfidence: company.patternConfidence,
    selectedEmailDomain: company.emailDomain,
    selectedPattern: company.emailPattern,
    domainEvidence: company.emailDomainEvidence,
    patternEvidence: company.patternEvidence
  });
  const aiRunning = refreshingFormat && actionMode === "ai-refresh";
  const limitedEvidence = evidenceSummary.startsWith("Limited evidence");
  const [supportSummary, conflictSummary] = evidenceSummary.split(" · ");
  return (
    <section
      className={`card ${styles.companyCard} ${styles.emailFormatCard}`}
      data-discover-tour="company-details"
      aria-label="Email format intelligence"
    >
      <div className={`${styles.panelHeader} ${styles.formatHeader}`}>
        <div className={styles.formatHeading}>
          <span className={styles.formatIcon}><AtSign aria-hidden="true" /></span>
          <div>
            <h2 className={styles.panelTitle}>Email format</h2>
            <p className={styles.panelSubtitle}>{discoveryMessage}</p>
          </div>
        </div>
        {hasEmailFormat && (
          <span className={styles.inferredTag} title="Generated addresses are inferred until verified.">
            <AlertCircle aria-hidden="true" /> Inferred · not verified
          </span>
        )}
      </div>
      <div className={styles.formatOverview}>
        <div className={styles.formatDetails}>
          <div className={styles.companyMetaGrid}>
            <div className={styles.formatMetric}>
              <div className={styles.formatMetricHeading}>
                <span className={styles.formatIcon}><Mail aria-hidden="true" /></span>
                <div className={styles.metaItem}>
                  <span className={styles.formatLabel}>Email domain</span>
                  <span className={styles.formatMetricValue}>{company.emailDomain ?? "Unavailable"}</span>
                  {domainDiffers && <span className={styles.metaHint}>Different from website</span>}
                </div>
              </div>
              <div className={styles.metaItem}>
                <span className={styles.formatLabel}>Email confidence</span>
                <ConfidenceIndicator level={emailConfidence} />
              </div>
            </div>
            <div className={styles.formatMetric}>
              <div className={styles.formatMetricHeading}>
                <span className={styles.formatIcon}><CodeXml aria-hidden="true" /></span>
                <div className={styles.metaItem}>
                  <span className={styles.formatLabel}>Email pattern</span>
                  <span className={styles.formatMetricValue}>
                    {company.emailPattern ? <code className={styles.patternCode}>{company.emailPattern}</code> : "—"}
                  </span>
                </div>
              </div>
              <div className={styles.metaItem}>
                <span className={styles.formatLabel}>Pattern confidence</span>
                <ConfidenceIndicator level={company.patternConfidence} />
              </div>
            </div>
          </div>
          <div className={styles.formatMetadata}>
            <div className={styles.formatMetadataItem}>
              <Globe aria-hidden="true" />
              <div className={styles.metaItem}>
                <span className={styles.formatLabel}>Company website</span>
                <span className={styles.metaValue}>{websiteDomain ?? "Unavailable"}</span>
              </div>
            </div>
            {company.emailFormatDiscoveredAt && (
              <div className={styles.formatMetadataItem}>
                <Clock3 aria-hidden="true" />
                <div className={styles.metaItem}>
                  <span className={styles.formatLabel}>Last checked</span>
                  <span className={styles.metaValue}>{formatDateTime(company.emailFormatDiscoveredAt)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className={styles.evidencePanel} data-discover-tour="email-evidence">
          <div className={styles.evidenceHeader}>
            <h3 className={styles.formatSectionTitle}>Evidence</h3>
            <span className={styles.evidenceAgreement}>
              {limitedEvidence ? (
                <span className={styles.evidenceConflict}><AlertCircle aria-hidden="true" />{evidenceSummary}</span>
              ) : (
                <>
                  <span className={styles.evidenceSupport}><CircleCheck aria-hidden="true" />{supportSummary}</span>
                  {conflictSummary && <span className={styles.evidenceConflict}><AlertCircle aria-hidden="true" />{conflictSummary}</span>}
                </>
              )}
            </span>
          </div>
          {firstDomainEvidence || firstPatternEvidence ? (
            <div className={styles.evidenceList}>
              {firstDomainEvidence && (
                <EvidenceItem
                  label={`Email domain: ${firstDomainEvidence.emailDomain}`}
                  sourceName={firstDomainEvidence.sourceName}
                  sourceUrl={firstDomainEvidence.sourceUrl}
                />
              )}
              {firstPatternEvidence && (
                <EvidenceItem
                  label={`Pattern: ${firstPatternEvidence.pattern}`}
                  sourceName={firstPatternEvidence.sourceName}
                  sourceUrl={firstPatternEvidence.sourceUrl}
                />
              )}
            </div>
          ) : (
            <span className={styles.metaHint}>{discoveryMessage}</span>
          )}
        </div>
      </div>
      <div className={styles.formatActions}>
        <div className={styles.formatActionText}>
          <h3 className={styles.formatSectionTitle}>Email format controls</h3>
          <span className={styles.metaHint}>One correction at a time.</span>
        </div>
        <div className={styles.formatButtonRow} role="group" aria-label="Email format corrections">
          <button
            type="button"
            className={`${styles.primaryButton} ${styles.formatPrimaryButton}`}
            onClick={() => onDiscoverEmailFormat(company, hasEmailFormat)}
            disabled={refreshingFormat}
            data-discover-tour="refresh-ai"
          >
            {aiRunning ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : <Sparkles aria-hidden="true" />}
            <span>{aiRunning ? "Refreshing…" : hasEmailFormat ? "Refresh with AI" : "Find with AI"}</span>
          </button>
          <button
            type="button"
            className={`${styles.ghostButton} ${actionMode === "source-url" ? styles.modeButtonActive : ""}`}
            onClick={() => onSelectMode("source-url")}
            disabled={refreshingFormat}
            aria-pressed={actionMode === "source-url"}
            aria-expanded={actionMode === "source-url"}
            data-discover-tour="source-url"
          >
            <Link2 aria-hidden="true" /> Use source URL
          </button>
          <button
            type="button"
            className={`${styles.ghostButton} ${actionMode === "manual-fix" ? styles.modeButtonActive : ""}`}
            onClick={() => onSelectMode("manual-fix")}
            disabled={refreshingFormat}
            aria-pressed={actionMode === "manual-fix"}
            aria-expanded={actionMode === "manual-fix"}
            data-discover-tour="manual-format"
          >
            <Pencil aria-hidden="true" /> Fix manually
          </button>
        </div>
        {/* ONE stable editor container — it swaps its contents by mode, so the
            card can never accumulate a second form no matter how buttons are
            clicked. */}
        <div className={styles.editorShell} data-discover-action-mode={actionMode}>
          {actionMode === "ai-refresh" && (
            <div className={`${styles.editorPanel} ${styles.editorProgress}`} role="status">
              <LoaderCircle aria-hidden="true" className={styles.spin} />
              <span>Refreshing… checking public email-format sources.</span>
            </div>
          )}
          {actionMode === "source-url" && (
            <div className={styles.editorPanel}>
              <div className={styles.editorHead}>
                <span className={styles.metaLabel}>Parse a public source</span>
                <CircularCloseButton compact label="Close source editor" onClick={onCloseEditor} disabled={refreshingFormat} />
              </div>
              <div className={styles.sourceRefreshRow}>
                <input
                  className={styles.input}
                  value={formatSourceUrl}
                  onChange={(event) => onFormatSourceUrlChange(event.target.value)}
                  placeholder="https://rocketreach.co/esri-email-format_b5c60d6df42e0c51"
                  aria-label="Specific public email-format source URL"
                  disabled={refreshingFormat}
                />
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => onRefreshEmailFormat(company, formatSourceUrl)}
                  disabled={refreshingFormat || !formatSourceUrl.trim()}
                >
                  {refreshingFormat ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : null}
                  <span>{refreshingFormat ? "Parsing…" : "Parse source"}</span>
                </button>
              </div>
            </div>
          )}
          {actionMode === "manual-fix" && (
            <div className={styles.editorPanel}>
              <div className={styles.editorHead}>
                <span className={styles.metaLabel}>Set the format manually</span>
                <CircularCloseButton compact label="Close manual editor" onClick={onCloseEditor} disabled={refreshingFormat} />
              </div>
              <div className={styles.manualFormatGrid}>
                <input
                  className={styles.input}
                  value={manualEmailDomain}
                  onChange={(event) => onManualEmailDomainChange(event.target.value)}
                  placeholder="amat.com"
                  aria-label="Manual email domain"
                  disabled={refreshingFormat}
                />
                <select
                  className={`${styles.input} ${styles.selectField}`}
                  value={manualEmailPattern}
                  onChange={(event) => onManualEmailPatternChange(event.target.value)}
                  aria-label="Manual email pattern"
                  disabled={refreshingFormat}
                >
                  {EMAIL_PATTERN_OPTIONS.map((pattern) => (
                    <option key={pattern} value={pattern}>
                      {pattern}
                    </option>
                  ))}
                </select>
                <select
                  className={`${styles.input} ${styles.selectField}`}
                  value={manualConfidence}
                  onChange={(event) => onManualConfidenceChange(event.target.value as ConfidenceLevel)}
                  aria-label="Manual confidence"
                  disabled={refreshingFormat}
                >
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => onManualEmailFormat(company)}
                  disabled={refreshingFormat || !manualEmailDomain.trim()}
                >
                  {refreshingFormat ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : null}
                  <span>{refreshingFormat ? "Applying…" : "Apply manual fix"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function EvidenceItem({ label, sourceName, sourceUrl }: { label: string; sourceName: string; sourceUrl: string | null }) {
  // Historical Hunter evidence can still inform an inference without bringing
  // the retired Finder provider name into the Discover workspace.
  const displaySourceName = /hunter/i.test(sourceName) ? "Public email format source" : sourceName;
  const content = (
    <>
      <FileText aria-hidden="true" className={styles.evidenceIcon} />
      <span className={styles.evidenceContent}>
        <span>{label}</span>
        <span className={styles.evidenceSource}>{displaySourceName}</span>
      </span>
      {sourceUrl && <ExternalLink aria-hidden="true" className={styles.evidenceIcon} />}
    </>
  );
  return sourceUrl ? (
    <a className={styles.evidenceItem} href={sourceUrl} target={EXTERNAL_LINK_TARGET} rel={EXTERNAL_LINK_REL}>
      {content}
    </a>
  ) : (
    <span className={styles.evidenceItem}>{content}</span>
  );
}

export function CompanySearchMissCard({
  attempt,
  onSearch
}: {
  attempt: Pick<CompanySearchNode, "requestedTitles" | "requestedLocations">;
  onSearch: () => void;
}) {
  const role = attempt.requestedTitles.map(titleCaseLabel).join(", ") || "Any role";
  const location = attempt.requestedLocations.map(titleCaseLabel).join(", ") || "Any location";

  return (
    <section className={`card ${styles.companySearchMiss}`} aria-label="Latest search">
      <span className={styles.companySearchIconTile} aria-hidden="true">
        <SearchX />
      </span>
      <div role="status" aria-atomic="true">
        <h2 className={styles.panelTitle}>{COMPANY_SEARCH_MISS_TITLE}</h2>
        <p className={styles.panelSubtitle}>{role} · {location}</p>
      </div>
      <button type="button" className={styles.secondaryButton} onClick={onSearch}>
        Try another search
      </button>
    </section>
  );
}

/**
 * "Search this company" dialog: compact same-company search — a new role
 * and/or location for the company already on this page, without going back to
 * the main Discover page. Opens from the premium header trigger as a CENTERED
 * MODAL CARD (the page's shared modalOverlay pattern, styled after the
 * confirm-dialog card) — never an always-visible full-width section. Escape,
 * the close X, and Cancel all collapse it. Duplicate role+location submits are
 * answered inline. Only an existing group with people points to "Add 10 more".
 */
function SearchCompanyCard({
  panelId,
  companyId,
  quota,
  jobTitle,
  location,
  searching,
  notice,
  onJobTitleChange,
  onLocationChange,
  onSubmit,
  onClose
}: {
  panelId: string;
  companyId: string;
  quota: DiscoverQuota | null;
  jobTitle: string;
  location: string;
  searching: boolean;
  notice: CompanySearchNotice | null;
  onJobTitleChange: (value: string) => void;
  onLocationChange: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const disabledReason = companySearchDisabledReason(quota, searching);
  // The dialog mounts on open — move focus straight into the first field so
  // opening never strands keyboard focus on nothing.
  const roleInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    roleInputRef.current?.focus();
  }, []);
  // The submit lives in the footer, outside the <form>, so it targets the form
  // by id — Enter in either field and the footer button share one submit path.
  const formId = `${panelId}-form`;
  const roleErrorId = `${formId}-role-error`;
  const locationErrorId = `${formId}-location-error`;
  const roleError = notice?.tone === "error" && notice.field === "ROLE" ? notice.message : null;
  const locationError = notice?.tone === "error" && notice.field === "LOCATION" ? notice.message : null;
  return (
    <div className={styles.modalOverlay} role="presentation">
      <div
        id={panelId}
        className={`card ${styles.modalCard} ${styles.companySearchCard}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="discover-company-search-title"
        aria-describedby="discover-company-search-subtitle"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !searching) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <div className={styles.companySearchHead}>
          <span className={styles.companySearchIconTile} aria-hidden="true">
            <Search />
          </span>
          <div className={styles.companySearchHeadCopy}>
            <h2 id="discover-company-search-title" className={styles.panelTitle}>
              {COMPANY_SEARCH_TITLE}
            </h2>
            <p id="discover-company-search-subtitle" className={styles.panelSubtitle}>
              {COMPANY_SEARCH_SUBTITLE}
            </p>
          </div>
          <CircularCloseButton label={COMPANY_SEARCH_CLOSE_LABEL} onClick={onClose} disabled={searching} />
        </div>
        <form
          id={formId}
          className={styles.companySearchForm}
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{COMPANY_SEARCH_ROLE_LABEL}</span>
            {/* Company is fixed on this page, so only roles/locations get
                suggestions — and this company's own roles/locations rank first
                (companyId). Single-token: the same-company search takes one role
                and one location. */}
            <SuggestionInput
              type="ROLE"
              companyId={companyId}
              value={jobTitle}
              onChange={onJobTitleChange}
              inputRef={roleInputRef}
              placeholder={COMPANY_SEARCH_ROLE_PLACEHOLDER}
              ariaLabel={COMPANY_SEARCH_ROLE_LABEL}
              ariaInvalid={Boolean(roleError)}
              ariaDescribedBy={roleError ? roleErrorId : undefined}
              disabled={searching}
              portalToBody
            />
            {roleError && (
              <span id={roleErrorId} className={styles.errorText} role="alert">
                {roleError}
              </span>
            )}
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{COMPANY_SEARCH_LOCATION_LABEL}</span>
            <SuggestionInput
              type="LOCATION"
              companyId={companyId}
              value={location}
              onChange={onLocationChange}
              placeholder={COMPANY_SEARCH_LOCATION_PLACEHOLDER}
              ariaLabel={COMPANY_SEARCH_LOCATION_LABEL}
              ariaInvalid={Boolean(locationError)}
              ariaDescribedBy={locationError ? locationErrorId : undefined}
              disabled={searching}
              portalToBody
            />
            {locationError && (
              <span id={locationErrorId} className={styles.errorText} role="alert">
                {locationError}
              </span>
            )}
          </div>
        </form>
        {notice && !notice.field && (
          <p
            className={notice.tone === "error" ? styles.errorText : styles.companySearchNote}
            role={notice.tone === "error" ? "alert" : "status"}
          >
            {notice.message}
          </p>
        )}
        {!notice && <p className={styles.fieldHint}>{COMPANY_SEARCH_HELPER}</p>}
        <div className={styles.companySearchFooter}>
          <QuotaIndicator quota={quota} />
          <div className={styles.companySearchFooterActions}>
            <button type="button" className={styles.ghostButton} onClick={onClose} disabled={searching}>
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              className={`${styles.primaryButton} ${styles.companySearchSubmit}`}
              disabled={disabledReason !== null}
              title={disabledReason ?? undefined}
            >
              {searching ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : <Search aria-hidden="true" />}
              <span>{searching ? COMPANY_SEARCH_LOADING_LABEL : COMPANY_SEARCH_BUTTON_LABEL}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StatusCard({
  search,
  quota,
  processing,
  onProcess,
  onCancel
}: {
  search: ProspectSearchNode;
  quota: DiscoverQuota | null;
  processing: boolean;
  onProcess: () => void;
  onCancel: () => void;
}) {
  const uiState = deriveDiscoverSearchUiState(search);
  const noResults = isNoResultsSearch(search);
  const badge = discoverSearchStatusBadge(search);
  const draft = search.status === "DRAFT";
  const failed = search.status === "FAILED";
  const canceled = search.status === "CANCELED";
  const serverProcessing = uiState.isProcessing;
  const busy = processing || serverProcessing;
  const processingLabel = discoverProcessingStageLabel(search.status);
  const error = failed ? formatSearchError(search) : null;
  const perSearch = quota?.resultsPerSearch ?? 10;
  const quotaBlocked = noResults
    ? Boolean(quota && !quota.unlimited && quota.peopleRemaining <= 0)
    : isProcessQuotaBlocked(quota, search.status);
  const resetLabel = formatNextAvailability(quota);
  const noResultsContext = [
    search.requestedTitles.length > 0
      ? search.requestedTitles.map((title) => titleCaseLabel(title)).join(", ")
      : "Any role",
    search.requestedLocations[0] ? titleCaseLabel(search.requestedLocations[0]) : "Any location"
  ].join(" · ");
  return (
    <div className={`card ${styles.statusCard}`} data-discover-tour="status-summary">
      <div className={styles.statusHead}>
        <BadgePill badge={badge} />
        <h2 className={styles.panelTitle}>{search.company?.name ?? search.requestedCompany}</h2>
      </div>
      {busy ? (
        <p className={styles.statusBody}>
          <LoaderCircle aria-hidden="true" className={styles.spin} /> {processingLabel} Your search is continuing in the
          background.
        </p>
      ) : failed ? (
        <>
          <p className={styles.statusBody}>
            <strong>{error?.title}</strong>
          </p>
          <p className={styles.statusBody}>{error?.message}</p>
        </>
      ) : noResults ? (
        <>
          <p className={styles.statusBody}>
            <strong>{NO_RESULTS_TITLE}</strong>
          </p>
          <p className={styles.statusBody}>{noResultsContext}</p>
          <p className={styles.statusBody}>
            {NO_RESULTS_COMPLETED_NOTE} {NO_RESULTS_BODY}
          </p>
        </>
      ) : canceled ? (
        <p className={styles.statusBody}>This search was canceled. Create a new one to discover people.</p>
      ) : draft && quotaBlocked ? (
        <p className={styles.statusBody}>
          You&apos;ve reached your Discover allowance for the last 24 hours.
          {resetLabel ? ` ${resetLabel}.` : ""}
        </p>
      ) : draft ? (
        <p className={styles.statusBody}>
          This search is still a draft. Run Process to resolve the company and discover up to {perSearch} people.
        </p>
      ) : (
        <p className={styles.statusBody}>Preparing results… Your search is continuing in the background.</p>
      )}
      <div className={styles.statusActions}>
        {!canceled && (draft || failed || noResults || busy) && (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onProcess}
            disabled={busy || quotaBlocked}
            data-discover-tour="process-action"
          >
            {busy ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : null}
            {noResults
              ? busy
                ? NO_RESULTS_RETRYING_LABEL
                : NO_RESULTS_RETRY_LABEL
              : failed
                ? busy
                  ? "Retrying search…"
                  : "Retry search"
                : busy
                  ? processingLabel
                  : "Process search"}
          </button>
        )}
        {(failed || noResults) && (
          <Link href="/prospects" className={styles.secondaryButton}>
            {NO_RESULTS_BACK_LABEL}
          </Link>
        )}
        {!canceled && !failed && !noResults && (
          <button type="button" className={styles.secondaryButton} onClick={onCancel} disabled={processing}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function SelectionCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  label,
  onChange
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      className={styles.selectionCheckbox}
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={onChange}
    />
  );
}

function FloatingSelectionDock({
  selectedCount,
  selectAllTotal,
  preparingExport,
  creatingImport,
  onDownload,
  onImport,
  onClear,
  onSelectAll
}: {
  selectedCount: number;
  selectAllTotal: number | null;
  preparingExport: boolean;
  creatingImport: boolean;
  onDownload: () => void;
  onImport: () => void;
  onClear: () => void;
  onSelectAll: () => void;
}) {
  const busy = preparingExport || creatingImport;
  const [displayedCount, setDisplayedCount] = useState(selectedCount);
  const [mounted, setMounted] = useState(selectedCount > 0);
  const [exiting, setExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (selectedCount > 0) {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setDisplayedCount(selectedCount);
      setMounted(true);
      setExiting(false);
      return;
    }

    if (!mounted) {
      return;
    }

    setExiting(true);
    exitTimerRef.current = setTimeout(() => {
      setMounted(false);
      setExiting(false);
      exitTimerRef.current = null;
    }, 200);

    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [mounted, selectedCount]);

  if (!mounted) {
    return null;
  }

  return (
    <div
      className={`${styles.selectionDock} ${exiting ? styles.selectionDockExiting : ""}`}
      data-discover-tour="bulk-actions"
      role="region"
      aria-label="Selection actions"
      aria-hidden={exiting || undefined}
    >
      <div className={styles.selectionDockStatus} aria-live="polite">
        <span className={styles.bulkSelectionCheck} aria-hidden="true">
          <Check />
        </span>
        <strong>{displayedCount} selected</strong>
      </div>
      {selectAllTotal !== null && (
        <button
          type="button"
          className={styles.selectAllButton}
          onClick={onSelectAll}
          aria-label={`Select all ${selectAllTotal} matching people`}
          data-discover-tour="select-all"
        >
          Select {selectAllTotal}
        </button>
      )}
      <div className={styles.selectionDockActions}>
        <button type="button" className={styles.bulkActionButton} onClick={onDownload} disabled={busy || exiting}>
          <Download aria-hidden="true" />
          <span>Export</span>
        </button>
        <button type="button" className={styles.bulkActionButton} onClick={onImport} disabled={busy || exiting}>
          <FileSpreadsheet aria-hidden="true" />
          <span>Import</span>
        </button>
        <button
          type="button"
          className={styles.bulkClearButton}
          onClick={onClear}
          disabled={busy || exiting}
          aria-label="Clear selection"
        >
          Clear
        </button>
      </div>
    </div>
  );
}

function PeopleTable({
  companyName,
  people,
  loading,
  error,
  copiedId,
  pageSelectionState,
  selectionScope,
  selection,
  filtersActive,
  searchActive,
  onClearFilters,
  onClearSearch,
  onTogglePage,
  onTogglePerson,
  onCopy
}: {
  companyName: string;
  people: PersonNode[];
  loading: boolean;
  error: string | null;
  copiedId: string | null;
  pageSelectionState: PageSelectionState;
  selectionScope: ProspectSelectionScope;
  selection: ProspectSelectionState;
  filtersActive: boolean;
  searchActive: boolean;
  onClearFilters: () => void;
  onClearSearch: () => void;
  onTogglePage: () => void;
  onTogglePerson: (personId: string) => void;
  onCopy: (person: PersonNode) => void;
}) {
  if (loading) {
    return (
      <div className={styles.table} role="table" aria-label="People">
        <div className={`${styles.row} ${styles.headRow}`} role="row">
          <span role="columnheader" aria-label="Select page" />
          <span role="columnheader">Person</span>
          <span role="columnheader">Role</span>
          <span role="columnheader">Location</span>
          <span role="columnheader">Inferred email</span>
          <span role="columnheader">Confidence</span>
          <span role="columnheader" className={styles.linkedinHead}>
            LinkedIn
          </span>
        </div>
        {Array.from({ length: 10 }).map((_, index) => (
          <div key={index} className={styles.row} role="row" aria-hidden="true">
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return <p className={styles.errorText}>{error}</p>;
  }
  if (people.length === 0) {
    if (searchActive) {
      return (
        <EmptyState
          icon={<Users aria-hidden="true" />}
          title="No people match your search"
          body="Try a different name, title, email, or location."
          compact
          action={
            <button type="button" className={styles.secondaryButton} onClick={onClearSearch}>
              Clear search
            </button>
          }
        />
      );
    }
    // With active role/location filters the empty state names them and offers a
    // one-click reset — never a blank table.
    if (filtersActive) {
      return (
        <EmptyState
          icon={<Users aria-hidden="true" />}
          title={FILTERED_PEOPLE_EMPTY_TITLE}
          body={FILTERED_PEOPLE_EMPTY_BODY}
          compact
          action={
            <button type="button" className={styles.secondaryButton} onClick={onClearFilters}>
              {CLEAR_FILTERS_LABEL}
            </button>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title="No people found for this role group"
        body="Try a different role group, clear the filter, or run another search."
        compact
      />
    );
  }

  return (
    <div className={styles.table} role="table" aria-label="People">
      <div className={`${styles.row} ${styles.headRow}`} role="row">
        <span role="columnheader" className={styles.cellSelect} data-discover-tour="people-selection">
          <SelectionCheckbox
            checked={pageSelectionState === "checked"}
            indeterminate={pageSelectionState === "indeterminate"}
            disabled={people.length === 0}
            label="Select people on this page"
            onChange={onTogglePage}
          />
        </span>
        <span role="columnheader">Person</span>
        <span role="columnheader">Role</span>
        <span role="columnheader">Location</span>
        <span role="columnheader" className={styles.inferredEmailHeader}>
          <span>Inferred email</span>
          <span className={styles.inferredEmailInfoWrap} data-discover-tour="inferred-warning">
            <button
              type="button"
              className={styles.inferredEmailInfo}
              aria-label="About inferred emails"
              aria-describedby={INFERRED_EMAIL_TOOLTIP_ID}
            >
              <Info aria-hidden="true" />
            </button>
            <span id={INFERRED_EMAIL_TOOLTIP_ID} role="tooltip" className={styles.inferredEmailTooltip}>
              {INFERRED_EMAIL_NOTICE}
            </span>
          </span>
        </span>
        <span role="columnheader">Confidence</span>
        <span role="columnheader" className={styles.linkedinHead}>
          LinkedIn
        </span>
      </div>
      {people.map((person) => {
        // A provider may genuinely lack name evidence; do not render a blank
        // cell or derive a name from its profile URL.
        const displayName = person.fullName.trim() || "Name unavailable";
        const badge = emailStatusBadge(person.emailStatus);
        const copyable = isEmailCopyable(person);
        const copied = copiedId === person.id;
        const selected = isProspectSelected(selection, person.id, selectionScope);
        return (
          <div className={styles.row} role="row" key={person.id}>
            <span className={styles.cellSelect} role="cell" data-label="Select">
              <SelectionCheckbox
                checked={selected}
                label={`Select ${displayName}`}
                onChange={() => onTogglePerson(person.id)}
              />
            </span>
            <span className={styles.cellName} role="cell" data-label="Person">
              <span className={styles.personName} title={displayName}>
                {displayName}
              </span>
            </span>
            <span className={styles.cellTitle} role="cell" data-label="Role" title={person.currentTitle ?? undefined}>
              {person.currentTitle ?? "—"}
            </span>
            <span className={styles.cellLocation} role="cell" data-label="Location">
              <MapPin aria-hidden="true" /> {personLocation(person)}
            </span>
            <span className={styles.cellEmail} role="cell" data-label="Inferred email">
              {copyable ? (
                <>
                  <span className={styles.emailText} title={person.inferredEmail ?? undefined}>
                    {person.inferredEmail}
                  </span>
                  <button
                    type="button"
                    className={`${styles.copyButton} ${copied ? styles.copyButtonCopied : ""}`}
                    onClick={() => onCopy(person)}
                    aria-label={copied ? "Copied" : `Copy ${person.inferredEmail}`}
                    title={copied ? "Copied" : "Copy email"}
                    data-discover-tour="copy-email"
                  >
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  </button>
                </>
              ) : (
                <span className={styles.emailUnavailable}>Unavailable</span>
              )}
            </span>
            <span className={styles.cellStatus} role="cell" data-label="Confidence">
              <BadgePill badge={badge} />
            </span>
            <span className={styles.cellLink} role="cell" data-label="LinkedIn">
              <LinkedInNote
                key={JSON.stringify([person.fullName, person.firstName, person.currentTitle, companyName])}
                person={person}
                company={companyName}
                aria-label={`LinkedIn note for ${displayName}`}
                data-discover-tour="profile-link"
              />
            </span>
          </div>
        );
      })}
    </div>
  );
}

function AddMorePeopleDialog({
  open,
  peopleCount,
  quota,
  expanding,
  target,
  onConfirm,
  onClose
}: {
  open: boolean;
  peopleCount: number;
  quota: DiscoverQuota | null;
  expanding: boolean;
  target: AddMoreTarget;
  onConfirm: (targetSearchId: string) => void;
  onClose: () => void;
}) {
  // When several role searches exist and no role tab pins the target, the user
  // must explicitly choose which search to extend — we never guess, and we
  // never add a batch to every role at once.
  const [chosenSearchId, setChosenSearchId] = useState<string>("");
  useEffect(() => {
    if (open) {
      setChosenSearchId(target.kind === "choose" ? target.options[0]?.id ?? "" : "");
    }
  }, [open, target]);

  if (!open) {
    return null;
  }

  const resolvedSearchId =
    target.kind === "search" ? target.search.id : target.kind === "choose" ? chosenSearchId : "";

  return (
    <div className={styles.modalOverlay} role="presentation">
      <div
        className={`card ${styles.modalCard} ${styles.addMoreCard}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="discover-add-more-title"
      >
        <div className={styles.panelHeader}>
          <div>
            <h2 id="discover-add-more-title" className={styles.panelTitle}>
              {ADD_MORE_DIALOG_TITLE}
            </h2>
            <p className={styles.panelSubtitle}>{ADD_MORE_DIALOG_SUBTITLE}</p>
          </div>
          <CircularCloseButton compact label="Close" onClick={onClose} disabled={expanding} />
        </div>

        {target.kind === "choose" && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Role group</span>
            <select
              className={`${styles.input} ${styles.selectField}`}
              value={chosenSearchId}
              onChange={(event) => setChosenSearchId(event.target.value)}
              disabled={expanding}
              aria-label="Role group to extend"
            >
              {target.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {addMoreSearchLabel(option)}
                </option>
              ))}
            </select>
            <span className={styles.fieldHint}>{ADD_MORE_CHOOSE_ROLE_HINT}</span>
          </label>
        )}

        <dl className={styles.addMoreSummary}>
          {target.kind === "search" && (
            <div className={styles.addMoreSummaryRow}>
              <dt>Role / location</dt>
              <dd>{addMoreSearchLabel(target.search)}</dd>
            </div>
          )}
          <div className={styles.addMoreSummaryRow}>
            <dt>Current people</dt>
            <dd>{Math.max(0, peopleCount)}</dd>
          </div>
          <div className={styles.addMoreSummaryRow}>
            <dt>People available</dt>
            <dd>{quota && !quota.unlimited ? quota.peopleRemaining : "Unlimited"}</dd>
          </div>
        </dl>

        <p className={styles.addMoreNote}>{ADD_MORE_DIALOG_NOTE}</p>

        <div className={styles.modalActions}>
          <button type="button" className="button secondary" onClick={onClose} disabled={expanding}>
            {ADD_MORE_CANCEL_LABEL}
          </button>
          <button
            type="button"
            className="button"
            onClick={() => resolvedSearchId && onConfirm(resolvedSearchId)}
            disabled={expanding || !resolvedSearchId}
          >
            {expanding ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : <UserPlus aria-hidden="true" />}
            <span>{expanding ? ADD_MORE_LOADING_LABEL : ADD_MORE_CONFIRM_LABEL}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The answer to an "Add 10 more" that added nobody: a centered dialog over the
 * page. Deliberately NOT an inline message in the People card and deliberately
 * not a reason to hide the button.
 *
 * Composed as a notice, not an alarm — medallion, one-measure sentence, one line
 * of guidance. It reports an outcome and gets out of the way: Close is the ONLY
 * action, deliberately. Starting another search belongs to the page's own
 * "Search this company" control, not to a dialog the user is trying to dismiss.
 */
function NoMorePeopleDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Escape dismisses, like every other dialog on this page.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Focus the only action, so Enter dismisses immediately.
  useEffect(() => {
    if (!open) {
      return;
    }
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className={styles.modalOverlay}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`card ${styles.modalCard} ${styles.outcomeCard}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="discover-no-more-people-title"
        aria-describedby="discover-no-more-people-body"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={styles.outcomeHead}>
          <span className={styles.outcomeIcon} aria-hidden="true">
            <UserRoundSearch />
          </span>
          <h2 id="discover-no-more-people-title" className={styles.outcomeTitle}>
            {ADD_MORE_NO_RESULTS_TITLE}
          </h2>
          <CircularCloseButton compact label="Close" onClick={onClose} />
        </div>

        <p id="discover-no-more-people-body" className={styles.outcomeBody}>
          {ADD_MORE_NO_RESULTS_BODY}
        </p>

        <p className={styles.outcomeHint}>
          <Compass aria-hidden="true" />
          <span>{ADD_MORE_NO_RESULTS_HINT}</span>
        </p>

        <div className={styles.modalActions}>
          <button type="button" className="button" ref={closeRef} onClick={onClose}>
            {ADD_MORE_NO_RESULTS_CLOSE_LABEL}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProspectReviewDialog({
  open,
  intent,
  review,
  loading,
  error,
  preparingExport,
  creatingImport,
  onClose,
  onDownload,
  onImport
}: {
  open: boolean;
  intent: ReviewIntent;
  review: ProspectSelectionReview | null;
  loading: boolean;
  error: string | null;
  preparingExport: boolean;
  creatingImport: boolean;
  onClose: () => void;
  onDownload: () => void;
  onImport: () => void;
}) {
  if (!open) {
    return null;
  }

  const exportableCount = review?.exportableCount ?? 0;
  const busy = loading || preparingExport || creatingImport;
  // The modal is action-specific: an export opens an export-only dialog and an
  // import opens an import-only dialog — never both actions at once.
  const isExport = intent === "download";
  const title = isExport ? "Review export" : "Review import";
  const ConfirmIcon = isExport ? Download : FileSpreadsheet;
  const confirmBusy = isExport ? preparingExport : creatingImport;
  const confirmBusyLabel = isExport ? "Preparing Excel file…" : "Creating import…";
  const confirmLabel = isExport ? `Export ${exportableCount} records` : `Import ${exportableCount} records`;
  const onConfirm = isExport ? onDownload : onImport;

  return (
    <div className={styles.modalOverlay} role="presentation">
      <div className={`card ${styles.modalCard} ${styles.reviewCard}`} role="dialog" aria-modal="true" aria-labelledby="prospect-review-title">
        <div className={styles.panelHeader}>
          <div>
            <h2 id="prospect-review-title" className={styles.panelTitle}>
              {title}
            </h2>
            <p className={styles.panelSubtitle}>Suppressed records and records without usable email addresses will be skipped.</p>
          </div>
          <CircularCloseButton label="Close" onClick={onClose} disabled={busy} />
        </div>

        {loading ? (
          <div className={styles.reviewLoading}>
            <LoaderCircle aria-hidden="true" className={styles.spin} />
            <span>Reviewing selected prospects…</span>
          </div>
        ) : error ? (
          <p className={styles.errorText}>{error}</p>
        ) : review ? (
          <>
            <dl className={styles.reviewGrid}>
              <div>
                <dt>Selected</dt>
                <dd>{review.selectedCount}</dd>
              </div>
              <div>
                <dt>Exportable</dt>
                <dd>{review.exportableCount}</dd>
              </div>
              <div>
                <dt>Unavailable email</dt>
                <dd>{review.unavailableEmailCount}</dd>
              </div>
              <div>
                <dt>Suppressed</dt>
                <dd>{review.suppressedCount}</dd>
              </div>
              {review.duplicateEmailCount > 0 && (
                <div>
                  <dt>Duplicate email</dt>
                  <dd>{review.duplicateEmailCount}</dd>
                </div>
              )}
            </dl>
            <p className={styles.reviewNote}>Generated email addresses remain inferred until verified.</p>
          </>
        ) : null}

        <div className={styles.modalActions}>
          <button type="button" className={styles.ghostButton} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <div className={styles.reviewActionGroup}>
            <button type="button" className={styles.primaryButton} onClick={onConfirm} disabled={busy || exportableCount <= 0}>
              {confirmBusy ? <LoaderCircle aria-hidden="true" className={styles.spin} /> : <ConfirmIcon aria-hidden="true" />}
              <span>{confirmBusy ? confirmBusyLabel : confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <>
      <div className={`card ${styles.qualityCard}`}>
        <div className={styles.skeletonLine} style={{ width: "32%" }} />
        <div className={styles.skeletonLine} style={{ width: "100%" }} />
        <div className={styles.skeletonLine} style={{ width: "55%" }} />
      </div>
      <div className={`card ${styles.companyCard}`}>
        <div className={styles.skeletonLine} style={{ width: "32%" }} />
        <div className={styles.skeletonLine} style={{ width: "55%" }} />
      </div>
      <div className={`card ${styles.peopleSection}`}>
        <div className={styles.tableSkeleton}>
          {Array.from({ length: 10 }).map((_, index) => (
            <div key={index} className={styles.skeletonRow} />
          ))}
        </div>
      </div>
    </>
  );
}
