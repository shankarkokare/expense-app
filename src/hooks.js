import * as planApi from './services/plan';
import { useEffect, useState } from 'react';
import * as api from './services/db';

// Generic live-subscription hook. Returns null while loading.
function useLive(subscribe, deps, enabled = true) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!enabled) {
      setData(null);
      return undefined;
    }
    return subscribe(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);
  return data;
}

export const useExpenses = (profile) =>
  useLive((cb) => api.watchExpenses(profile, cb), [profile?.id, profile?.role], !!profile);
export const useExpense = (id) => useLive((cb) => api.watchExpense(id, cb), [id], !!id);
export const useUsers = (enabled = true) => useLive((cb) => api.watchUsers(cb), [], enabled);
export const useAdminContact = (enabled = true) => useLive((cb) => api.watchAdminContact(cb), [], enabled);
export const useVendors = () => useLive((cb) => api.watchVendors(cb), []);
export const useVendor = (id) => useLive((cb) => api.watchVendor(id, cb), [id], !!id);
export const useFarms = () => useLive((cb) => api.watchFarms(cb), []);
export const useCrops = () => useLive((cb) => api.watchCrops(cb), []);
export const useBankTxns = (profile) =>
  useLive((cb) => api.watchBankTxns(profile, cb), [profile?.id, profile?.role], !!profile);
export const useBankTxn = (id) => useLive((cb) => api.watchBankTxn(id, cb), [id], !!id);
export const useLoans = (profile) => useLive((cb) => api.watchLoans(profile, cb), [profile?.id, profile?.role], !!profile);
export const useMoneyEntries = (profile, book) =>
  useLive((cb) => api.watchMoneyEntries(profile, book, cb), [profile?.id, profile?.role, profile?.investAccess, book], !!profile && !!book);
export const useLoan = (id) => useLive((cb) => api.watchLoan(id, cb), [id], !!id);
export const useEvents = (profile) => useLive((cb) => api.watchEvents(profile, cb), [profile?.id, profile?.role], !!profile);
export const useEvent = (id) => useLive((cb) => api.watchEvent(id, cb), [id], !!id);
export const useEventExpenses = (profile, eventId, canSeeAll = false) =>
  useLive((cb) => api.watchEventExpenses(profile, eventId, cb, canSeeAll), [profile?.id, profile?.role, eventId, canSeeAll], !!profile && !!eventId);
export const useCropExpenses = (profile, cropId) =>
  useLive((cb) => api.watchCropExpenses(profile, cropId, cb), [profile?.id, profile?.role, cropId], !!profile && !!cropId);
export const useFundTxns = (profile) => useLive((cb) => api.watchFundTxns(profile, cb), [profile?.id, profile?.role], !!profile);
export const useTranslations = (on = true) => useLive((cb) => api.watchTranslations(cb), [], on);
export const useMasterItems = () => useLive((cb) => api.watchMasterItems(cb), []);
export const useInbox = (enabled = true) => useLive((cb) => api.watchInbox(cb), [], enabled);
export const useSettlements = (profile) =>
  useLive((cb) => api.watchSettlements(profile, cb), [profile?.id, profile?.role], !!profile);
export const useReceivedFunds = (profile) =>
  useLive((cb) => api.watchReceivedFunds(profile, cb), [profile?.id, profile?.role], !!profile);
// Source-of-funds links (admin & supervisors)
export const useFundUses = (enabled = true) => useLive((cb) => api.watchFundUses(cb), [], enabled);
export const useReminders = (profile) => useLive((cb) => api.watchReminders(profile, cb), [profile?.id, profile?.role], !!profile);

// event planning, trips and the people directory
export const usePlan = (eventId) => useLive((cb) => planApi.watchPlan(eventId, cb), [eventId], !!eventId);
export const useTrips = (profile) => useLive((cb) => planApi.watchTrips(profile, cb), [profile?.id, profile?.role], !!profile);
export const useTrip = (id) => useLive((cb) => planApi.watchTrip(id, cb), [id], !!id);
export const useTripItems = (id) => useLive((cb) => planApi.watchTripItems(id, cb), [id], !!id);
export const useDirectory = (enabled = true) => useLive((cb) => planApi.watchDirectory(cb), [], enabled);
export const useTripPlans = (id) => useLive((cb) => planApi.watchTripPlans(id, cb), [id], !!id);
export const useBankLoans = (enabled = true) => useLive((cb) => planApi.watchBankLoans(cb), [], enabled);
export const useBankLoan = (id) => useLive((cb) => planApi.watchBankLoan(id, cb), [id], !!id);
export const useLoanPayments = (id) => useLive((cb) => planApi.watchLoanPayments(id, cb), [id], !!id);
