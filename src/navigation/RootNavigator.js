import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import ReminderAlert from '../components/ReminderAlert';

import FarmsScreen from '../screens/farm/FarmsScreen';
import FarmDetail from '../screens/farm/FarmDetail';
import FarmForm from '../screens/farm/FarmForm';
import CropForm from '../screens/farm/CropForm';
import BankScreen from '../screens/bank/BankScreen';
import LoansScreen from '../screens/money/LoansScreen';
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
import VoiceAssistant, { VoiceHeaderButton } from '../components/VoiceAssistant';
import { useExpenses, useUsers, useBankTxns, useInbox } from '../hooks';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { backfillExpenseKeys } from '../services/db';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const stackOpts = {
  headerTintColor: colors.primary,
  headerTitleStyle: { color: colors.text },
  contentStyle: { backgroundColor: colors.bg },
};

// tabs: [name, component, icon]
const noBadges = () => ({});

// Live counts shown as red badges on the tabs
function useAdminBadges() {
  const { profile } = useAuth();
  const expenses = useExpenses(profile) || [];
  const users = useUsers() || [];
  const bank = useBankTxns(profile) || [];
  const inbox = useInbox() || [];
  const pending = expenses.filter((e) => e.status === 'pending').length;
  const toSettle = expenses.filter((e) => e.status === 'processed').length;
  const more =
    toSettle + users.filter((u) => u.status === 'pending').length + bank.filter((t) => t.status === 'pending').length + inbox.length;
  return { Requests: pending, More: more };
}

function useSupervisorBadges() {
  const { profile } = useAuth();
  const expenses = useExpenses(profile) || [];
  const todo = expenses.filter((e) => e.supervisorId === profile.id && ['approved', 'processing', 'partial'].includes(e.status)).length;
  return { Tasks: todo };
}

function makeTabs(tabs, useBadges = noBadges) {
  return function RoleTabs({ navigation }) {
    const badges = useBadges();
    // leave room for the phone's own navigation buttons / gesture bar
    const insets = useSafeAreaInsets();
    const bottom = Math.max(insets.bottom, 8);
    return (
      <Tab.Navigator
        screenOptions={({ route }) => ({
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
          tabBarStyle: { borderTopWidth: 0, paddingTop: 6, height: 58 + bottom, paddingBottom: bottom, backgroundColor: '#fff', elevation: 16, shadowColor: '#0B3D2A', shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: -3 } },
          tabBarIcon: ({ color, size, focused }) => (
            <View style={{ backgroundColor: focused ? colors.primaryLight : 'transparent', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 3 }}>
              <Ionicons name={(tabs.find((t) => t[0] === route.name)[2] || '').replace(focused ? '-outline' : '@@', '')} size={size - 2} color={color} />
            </View>
          ),
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.bg },
          headerTitleAlign: 'left',
          headerTitleStyle: { color: colors.text, fontWeight: '800', fontSize: 20 },
          tabBarBadge: badges[route.name] ? badges[route.name] : undefined,
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <VoiceHeaderButton />
              <TouchableOpacity onPress={() => navigation.navigate('Profile')} style={{ marginRight: 16 }}>
                <Ionicons name="person-circle-outline" size={28} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ),
        })}
      >
        {tabs.map(([name, comp]) => (
          <Tab.Screen key={name} name={name} component={comp} />
        ))}
      </Tab.Navigator>
    );
  };
}

const AdminTabs = makeTabs([
  ['Home', HomeScreen, 'home-outline'],
  ['Requests', AdminRequests, 'document-text-outline'],
  ['Events', EventsScreen, 'calendar-outline'],
  ['Money', LoansScreen, 'wallet-outline'],
  ['Farms', FarmsScreen, 'leaf-outline'],
  ['More', AdminMore, 'menu-outline'],
], useAdminBadges);

const SupervisorTabs = makeTabs([
  ['Home', HomeScreen, 'home-outline'],
  ['Tasks', SupervisorTasks, 'construct-outline'],
  ['Events', EventsScreen, 'calendar-outline'],
  ['Farms', FarmsScreen, 'leaf-outline'],
  ['Money', LoansScreen, 'wallet-outline'],
  ['Reports', ReportsScreen, 'pie-chart-outline'],
], useSupervisorBadges);

const UserTabs = makeTabs([
  ['Home', HomeScreen, 'home-outline'],
  ['My Requests', MyRequests, 'list-outline'],
  ['Events', EventsScreen, 'calendar-outline'],
  ['Farms', FarmsScreen, 'leaf-outline'],
  ['Money', LoansScreen, 'wallet-outline'],
  ['Reports', ReportsScreen, 'pie-chart-outline'],
]);

const TABS_BY_ROLE = { admin: AdminTabs, supervisor: SupervisorTabs, user: UserTabs };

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

  const Home = TABS_BY_ROLE[profile.role] || UserTabs;
  return (
    <>
      <SmsAutoSync profile={profile} />
      <EmiReminder profile={profile} />
      <VoiceAssistant profile={profile} />
      <ReminderAlert profile={profile} />
      {profile.role === 'admin' ? <ExpenseKeyBackfill profile={profile} /> : null}
      <Stack.Navigator screenOptions={stackOpts}>
      <Stack.Screen name="Main" component={Home} options={{ headerShown: false }} />
      <Stack.Screen name="ExpenseDetail" component={ExpenseDetail} options={{ title: 'Expense Request' }} />
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'My Profile' }} />
      <Stack.Screen name="FarmDetail" component={FarmDetail} options={{ title: 'Farm' }} />
      <Stack.Screen name="CropForm" component={CropForm} options={{ title: 'Crop' }} />
      <Stack.Screen name="BankTxnReview" component={BankTxnReview} options={{ title: 'Bank Transaction' }} />
      <Stack.Screen name="Bank" component={BankScreen} options={{ title: 'Bank SMS Transactions' }} />
      <Stack.Screen name="LoanForm" component={LoanForm} options={({ route }) => ({ title: route.params?.loan ? 'Edit Entry' : 'Lend / Borrow Entry' })} />
      <Stack.Screen name="LoanDetail" component={LoanDetail} options={{ title: 'Entry' }} />
      <Stack.Screen name="NewRequest" component={NewRequest} options={({ route }) => ({ title: route.params?.eventId ? 'Add Event Expense' : 'New Expense Request' })} />
      <Stack.Screen name="EventDetail" component={EventDetail} options={{ title: 'Event' }} />
      <Stack.Screen name="FundLedger" component={FundLedger} options={{ title: 'Advance fund' }} />
      <Stack.Screen name="MasterLists" component={MasterLists} options={{ title: 'Dropdown Lists' }} />
      <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: 'Reminders' }} />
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
    </>
  );
}
