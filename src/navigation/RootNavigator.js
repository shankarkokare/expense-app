import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AppHeader from '../components/AppHeader';
import { useAuth } from '../context/AuthContext';
import { Loader } from '../components/ui';
import { colors } from '../theme';

import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import AdminSetupScreen from '../screens/auth/AdminSetupScreen';
import PendingScreen from '../screens/auth/PendingScreen';
import VerifyEmailScreen from '../screens/auth/VerifyEmailScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';

import AdminDashboard from '../screens/admin/AdminDashboard';
import AdminRequests from '../screens/admin/AdminRequests';
import AdminUsers from '../screens/admin/AdminUsers';
import MarathiNames from '../screens/admin/MarathiNames';
import AdminVendors from '../screens/admin/AdminVendors';
import AdminSettlements from '../screens/admin/AdminSettlements';
import VendorForm from '../screens/admin/VendorForm';
import SettleScreen from '../screens/admin/SettleScreen';
import WhatsAppInbox from '../screens/admin/WhatsAppInbox';

import SupervisorTasks from '../screens/supervisor/SupervisorTasks';
import SupervisorSettlements from '../screens/supervisor/SupervisorSettlements';

import MyRequests from '../screens/user/MyRequests';
import NewRequest from '../screens/user/NewRequest';

import ExpenseDetail from '../screens/common/ExpenseDetail';
import ProfileScreen from '../screens/common/ProfileScreen';
import ReportsScreen from '../screens/common/ReportsScreen';
import HomeScreen from '../screens/common/HomeScreen';
import RemindersScreen from '../screens/common/RemindersScreen';
import AppLock from '../components/AppLock';
import CallProvider from '../components/CallProvider';
import EventManage from '../screens/events/EventManage';
import ActivityDetail from '../screens/events/ActivityDetail';
import FactorGroup from '../screens/events/FactorGroup';
import CostGroup from '../screens/events/CostGroup';
import CostCompare from '../screens/events/CostCompare';
import ProdPlan from '../screens/events/ProdPlan';
import AnalysisDetail from '../screens/events/AnalysisDetail';
import RequirementsDetail from '../screens/events/RequirementsDetail';
import TripsScreen from '../screens/trips/TripsScreen';
import BankLoansScreen from '../screens/loans/BankLoansScreen';
import BankLoanForm from '../screens/loans/BankLoanForm';
import BankLoanDetail from '../screens/loans/BankLoanDetail';
import TripForm from '../screens/trips/TripForm';
import TripDetail from '../screens/trips/TripDetail';
import PeopleScreen from '../screens/common/PeopleScreen';
import ReminderAlert from '../components/ReminderAlert';

import FarmsScreen from '../screens/farm/FarmsScreen';
import FarmDetail from '../screens/farm/FarmDetail';
import FarmForm from '../screens/farm/FarmForm';
import CropDetail from '../screens/farm/CropDetail';
import CropForm from '../screens/farm/CropForm';
import BankScreen from '../screens/bank/BankScreen';
import LoansScreen, { InvestmentsScreen, MoneySection } from '../screens/money/LoansScreen';
import LoanForm from '../screens/money/LoanForm';
import LoanDetail from '../screens/money/LoanDetail';
import AdminMore from '../screens/admin/AdminMore';
import EventsScreen from '../screens/events/EventsScreen';
import EventDetail from '../screens/events/EventDetail';
import EventForm from '../screens/events/EventForm';
import SupervisorFunds from '../screens/funds/SupervisorFunds';
import FundLedger from '../screens/funds/FundLedger';
import MasterLists from '../screens/common/MasterLists';
import EditExpense from '../screens/common/EditExpense';
import BankTxnReview from '../screens/bank/BankTxnReview';
import { useAutoSmsSync } from '../services/sms';
import EmiReminder from '../components/EmiReminder';
import VoiceAssistant from '../components/VoiceAssistant';
import SimpleExpense from '../screens/user/SimpleExpense';
import SimpleMoney from '../screens/user/SimpleMoney';
import SimpleLoan from '../screens/user/SimpleLoan';
import SpeechEvents from '../components/SpeechEvents';
import AutoNames from '../components/AutoNames';
import MoreScreen from '../screens/common/MoreScreen';
import { useExpenses } from '../hooks';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { backfillExpenseKeys } from '../services/db';

const Stack = createNativeStackNavigator();

const stackOpts = {
  headerTintColor: colors.primary,
  headerTitleStyle: { color: colors.text },
  contentStyle: { backgroundColor: colors.bg },
};

// No bottom tabs: Home has every quick action, and each page has Back + Home in its header
const pageOpts = {
  header: (props) => <AppHeader {...props} />,
  contentStyle: { backgroundColor: colors.bg },
  animation: 'slide_from_right',
};

// The pages reached from Home, per role: [name, component, title]
const MAIN_BY_ROLE = {
  admin: [
    ['Requests', AdminRequests, 'Requests'],
    ['Money', LoansScreen, 'Money'],
    ['Investments', InvestmentsScreen, 'Investments'],
    ['Events', EventsScreen, 'Events'],
    ['Farms', FarmsScreen, 'Farms'],
    ['Reports', ReportsScreen, 'Reports'],
    ['More', AdminMore, 'More'],
  ],
  supervisor: [
    ['Tasks', SupervisorTasks, 'Tasks'],
    ['Money', LoansScreen, 'Money'],
    ['Investments', InvestmentsScreen, 'Investments'],
    ['Events', EventsScreen, 'Events'],
    ['Farms', FarmsScreen, 'Farms'],
    ['Reports', ReportsScreen, 'Reports'],
    ['More', MoreScreen, 'More'],
  ],
  user: [
    ['My Requests', MyRequests, 'My requests'],
    ['Money', LoansScreen, 'Money'],
    ['Investments', InvestmentsScreen, 'Investments'],
    ['Events', EventsScreen, 'Events'],
    ['Farms', FarmsScreen, 'Farms'],
    ['Reports', ReportsScreen, 'Reports'],
    ['More', MoreScreen, 'More'],
  ],
};

// Admin, once per phone: index the expenses saved before the duplicate check existed,
// so supervisors and users are warned about those too
const KEYS_FLAG = 'expenseKeysBackfill_v1';
function ExpenseKeyBackfill({ profile }) {
  const expenses = useExpenses(profile);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (!expenses || started.current) return;
    started.current = true;
    (async () => {
      try {
        if (await AsyncStorage.getItem(KEYS_FLAG)) return;
        await backfillExpenseKeys(expenses, profile);
        await AsyncStorage.setItem(KEYS_FLAG, String(Date.now()));
      } catch (e) {
        console.warn('Expense key backfill failed (will retry next time)', e);
      }
    })();
  }, [expenses, profile]);
  return null;
}

// Reads new bank SMS whenever the app opens (Android, once permission is given)
function SmsAutoSync({ profile }) {
  useAutoSmsSync(profile);
  return null;
}

export default function RootNavigator() {
  const { user, profile, loading, emailVerified } = useAuth();
  if (loading) return <Loader />;

  if (!user) {
    return (
      <Stack.Navigator screenOptions={stackOpts}>
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Register" component={RegisterScreen} options={{ title: 'Create Account' }} />
        <Stack.Screen name="AdminSetup" component={AdminSetupScreen} options={{ title: 'Admin Setup' }} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ title: 'Reset Password' }} />
      </Stack.Navigator>
    );
  }

  // Email must be verified first (6-digit code or link)
  if (!emailVerified) return <VerifyEmailScreen />;

  // Logged in but not yet approved by admin (or rejected/disabled)
  if (!profile || profile.status !== 'approved') return <PendingScreen />;

  const mainPages = MAIN_BY_ROLE[profile.role] || MAIN_BY_ROLE.user;
  return (
    <CallProvider profile={profile}>
      <SmsAutoSync profile={profile} />
      <EmiReminder profile={profile} />
      <SpeechEvents />
      <AutoNames />
      {profile.role !== 'user' ? <VoiceAssistant profile={profile} /> : null}
      <ReminderAlert profile={profile} />
      <AppLock profile={profile} />
      {profile.role === 'admin' ? <ExpenseKeyBackfill profile={profile} /> : null}
      <Stack.Navigator screenOptions={pageOpts}>
      <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      {mainPages.map(([name, comp, title]) => (
        <Stack.Screen key={name} name={name} component={comp} options={{ title }} />
      ))}
      <Stack.Screen name="ExpenseDetail" component={ExpenseDetail} options={{ title: 'Expense Request' }} />
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'My Profile' }} />
      <Stack.Screen name="FarmDetail" component={FarmDetail} options={{ title: 'Farm' }} />
      <Stack.Screen name="CropForm" component={CropForm} options={{ title: 'Crop' }} />
      <Stack.Screen name="CropDetail" component={CropDetail} options={{ title: 'Crop' }} />
      <Stack.Screen name="BankTxnReview" component={BankTxnReview} options={{ title: 'Bank Transaction' }} />
      <Stack.Screen name="Bank" component={BankScreen} options={{ title: 'Bank SMS Transactions' }} />
      <Stack.Screen name="LoanForm" component={LoanForm} options={({ route }) => ({ title: route.params?.loan ? 'Edit Entry' : 'Lend / Borrow Entry' })} />
      <Stack.Screen name="LoanDetail" component={LoanDetail} options={{ title: 'Entry' }} />
      <Stack.Screen name="SimpleExpense" component={SimpleExpense} options={{ headerShown: false }} />
      <Stack.Screen name="SimpleMoney" component={SimpleMoney} options={{ headerShown: false }} />
      <Stack.Screen name="SimpleLoan" component={SimpleLoan} options={{ headerShown: false }} />
      <Stack.Screen name="NewRequest" component={NewRequest} options={({ route }) => ({ title: route.params?.eventId ? 'Add Event Expense' : 'New Expense Request' })} />
      <Stack.Screen name="EventDetail" component={EventDetail} options={{ title: 'Event' }} />
      <Stack.Screen name="EventManage" component={EventManage} options={{ title: 'Event management' }} />
      <Stack.Screen name="ActivityDetail" component={ActivityDetail} options={{ title: 'Activity' }} />
      <Stack.Screen name="AnalysisDetail" component={AnalysisDetail} options={{ title: 'Analysis' }} />
      <Stack.Screen name="RequirementsDetail" component={RequirementsDetail} options={{ title: 'Requirements' }} />
      <Stack.Screen name="FactorGroup" component={FactorGroup} options={{ title: 'Factors' }} />
      <Stack.Screen name="CostGroup" component={CostGroup} options={{ title: 'Costs' }} />
      <Stack.Screen name="CostCompare" component={CostCompare} options={{ title: 'Cost comparison' }} />
      <Stack.Screen name="ProdPlan" component={ProdPlan} options={{ title: 'Production plan' }} />
      <Stack.Screen name="Trips" component={TripsScreen} options={{ title: 'Trips' }} />
      <Stack.Screen name="BankLoans" component={BankLoansScreen} options={{ title: 'Loans' }} />
      <Stack.Screen name="BankLoanForm" component={BankLoanForm} options={({ route }) => ({ title: route.params?.loan ? 'Edit loan' : 'New loan' })} />
      <Stack.Screen name="BankLoanDetail" component={BankLoanDetail} options={{ title: 'Loan' }} />
      <Stack.Screen name="TripForm" component={TripForm} options={({ route }) => ({ title: route.params?.trip ? 'Edit trip' : 'New trip' })} />
      <Stack.Screen name="TripDetail" component={TripDetail} options={{ title: 'Trip' }} />
      <Stack.Screen name="FundLedger" component={FundLedger} options={{ title: 'Advance fund' }} />
      <Stack.Screen name="MasterLists" component={MasterLists} options={{ title: 'Dropdown Lists' }} />
      <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: 'Reminders' }} />
      <Stack.Screen name="People" component={PeopleScreen} options={{ title: 'People & calls' }} />
      <Stack.Screen name="MoneySection" component={MoneySection} options={{ title: 'Money' }} />
      <Stack.Screen name="EditExpense" component={EditExpense} options={{ title: 'Edit Expense' }} />
      <Stack.Screen name="EventForm" component={EventForm} options={({ route }) => ({ title: route.params?.event ? 'Edit Event' : 'Create Event' })} />
      {profile.role === 'admin' ? (
        <>
          <Stack.Screen
            name="VendorForm"
            component={VendorForm}
            options={({ route }) => ({ title: route.params?.vendor ? 'Edit Vendor' : 'Onboard Vendor' })}
          />
          <Stack.Screen name="Settle" component={SettleScreen} options={({ route }) => ({ title: route.params?.supervisorId ? 'Settle with Supervisor' : 'Batch Settlement' })} />
          <Stack.Screen
            name="FarmForm"
            component={FarmForm}
            options={({ route }) => ({ title: route.params?.farm ? 'Edit Farm' : 'Register Farm' })}
          />
          <Stack.Screen name="Users" component={AdminUsers} options={{ title: 'Users & Supervisors' }} />
          <Stack.Screen name="MarathiNames" component={MarathiNames} options={{ title: 'Marathi names' }} />
          <Stack.Screen name="Settlements" component={AdminSettlements} options={{ title: 'Settlements' }} />
          <Stack.Screen name="Dashboard" component={AdminDashboard} options={{ title: 'Insights' }} />
          <Stack.Screen name="SupervisorFunds" component={SupervisorFunds} options={{ title: 'Supervisor Funds' }} />
          <Stack.Screen name="Vendors" component={AdminVendors} options={{ title: 'Vendors' }} />
          <Stack.Screen name="WhatsAppInbox" component={WhatsAppInbox} options={{ title: 'WhatsApp Bills to Match' }} />
        </>
      ) : (
        <Stack.Screen name="Settlements" component={SupervisorSettlements} options={{ title: profile.role === 'supervisor' ? 'Settlements & advance' : 'Settlements' }} />
      )}
      </Stack.Navigator>
    </CallProvider>
  );
}
