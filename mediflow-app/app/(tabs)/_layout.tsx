import { Tabs } from 'expo-router';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Home, BarChart2, Package, Users, Menu } from 'lucide-react-native';

function TabIcon({ icon: Icon, focused, label }: { icon: any; focused: boolean; label: string }) {
  return (
    <View style={[tabStyles.iconWrap, focused && tabStyles.iconWrapActive]}>
      <Icon size={22} color={focused ? '#1a7fe8' : '#94a3b8'} strokeWidth={focused ? 2.5 : 1.8} />
      <Text style={[tabStyles.label, focused && tabStyles.labelActive]}>{label}</Text>
    </View>
  );
}

const tabStyles = StyleSheet.create({
  iconWrap: { alignItems: 'center', paddingTop: 4 },
  iconWrapActive: {},
  label: { fontSize: 10, marginTop: 2, color: '#94a3b8', fontWeight: '500' },
  labelActive: { color: '#1a7fe8', fontWeight: '700' },
});

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: '#e2e8f0',
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
        },
        tabBarShowLabel: false,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon={Home} focused={focused} label="HOME" />,
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon={BarChart2} focused={focused} label="DASHBOARD" />,
        }}
      />
      <Tabs.Screen
        name="items"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon={Package} focused={focused} label="ITEMS" />,
        }}
      />
      <Tabs.Screen
        name="parties"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon={Users} focused={focused} label="PARTIES" />,
        }}
      />
      <Tabs.Screen
        name="menu"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon icon={Menu} focused={focused} label="MENU" />,
        }}
      />
    </Tabs>
  );
}
