
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { UserProfile, SkillLevel, Rider, RiderStatus, AreaScanResult, RideSummary, PublicRide, RideDetails, RiderRole, SubGroup } from './types';
import { scanArea } from './services/geminiService';
import {
  LogoIcon, HistoryIcon, UserIcon, ScanIcon, SettingsIcon, BackIcon, ShareIcon, MapPinIcon, CafeIcon, BikeShopIcon, RestroomIcon, ViewPointIcon, CheckIcon, XIcon, SpinnerIcon, GoogleIcon, MailIcon, LockIcon, NavigationIcon, MedalIcon, SpeedIcon, CameraIcon, FacebookIcon, InstagramIcon, TikTokIcon, MessageIcon, PlusIcon, MinusIcon, CrosshairIcon, GroupRideIcon, WarningIcon, CalendarIcon, ClockIcon, SOSIcon, FuelIcon, WrenchIcon, FirstAidIcon, ChevronRightIcon, ClipboardListIcon, EyeIcon, ChevronDownIcon, ChevronUpIcon, InfoIcon
} from './components/Icons';

type Screen = 'welcome' | 'login' | 'create_account' | 'email_verification' | 'onboarding' | 'home' | 'host_menu' | 'create_ride_now' | 'create_ride_schedule' | 'scheduled_confirmation' | 'hosting' | 'joining' | 'in_ride' | 'profile' | 'scan' | 'end_ride' | 'emergency';

// Mock data for profiles and ride history
const mockProfile: UserProfile = {
  name: 'Alex Rider',
  icon: '🚴‍♂️',
  bikeType: 'Road Bike',
  emergencyContact: 'Jane Doe (555-1234)',
  medicalConditions: 'Asthma (Inhaler in back pocket)',
  otherInfo: 'Blood Type O+',
  skillLevel: SkillLevel.Intermediate,
  rideHistory: [
    {
      id: 'ride1',
      date: 'Oct 26, 2023',
      distance: '22.5 mi',
      duration: '1:15:43',
      notes: 'Beautiful autumn ride through the hills. A bit chilly!',
      accolades: ['Hill Climber', 'Century Mark'],
    },
    {
      id: 'ride2',
      date: 'Oct 24, 2023',
      distance: '12.1 mi',
      duration: '0:40:12',
      notes: 'Quick evening spin around the lake.',
      accolades: ['Speed Demon'],
    },
     {
      id: 'ride3',
      date: 'Oct 21, 2023',
      distance: '35.8 mi',
      duration: '2:05:20',
      notes: '',
      accolades: ['Long Haul', 'Group Leader'],
    }
  ]
};

const mockPublicRides: PublicRide[] = [
    { id: 'pub-ride-1', hostName: 'Maria', hostIcon: '🚵‍♀️', riderCount: 5, riderCapacity: 10, skillLevel: SkillLevel.Intermediate, distance: 2.5 },
    { id: 'pub-ride-2', hostName: 'John', hostIcon: '🤖', riderCount: 8, riderCapacity: 8, skillLevel: SkillLevel.Advanced, distance: 4.1 },
    { id: 'pub-ride-3', hostName: 'Casual Cruisers', hostIcon: '🐢', riderCount: 3, riderCapacity: 15, skillLevel: SkillLevel.Beginner, distance: 1.2 },
];

const GROUP_COLORS = [
    { id: 'blue', name: 'Blue', bg: 'bg-blue-500', border: 'border-blue-500', text: 'text-blue-500' },
    { id: 'purple', name: 'Purple', bg: 'bg-purple-500', border: 'border-purple-500', text: 'text-purple-500' },
    { id: 'orange', name: 'Orange', bg: 'bg-orange-500', border: 'border-orange-500', text: 'text-orange-500' },
    { id: 'pink', name: 'Pink', bg: 'bg-pink-500', border: 'border-pink-500', text: 'text-pink-500' },
];

const App: React.FC = () => {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');
  const [userLocation, setUserLocation] = useState<{ lat: number, lng: number } | null>(null);
  const [rideCode, setRideCode] = useState<string>('');
  const [spectatorCode, setSpectatorCode] = useState<string>('');
  const [radius, setRadius] = useState<number>(200); // in feet
  const [riders, setRiders] = useState<Rider[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [joinRequests, setJoinRequests] = useState<{ id: string, name: string, icon: string }[]>([]);
  const [isRideActive, setIsRideActive] = useState(false);
  const [codeRequests, setCodeRequests] = useState<{ userId: string, userName: string, userIcon: string, rideId: string }[]>([]);
  const [joinRequestStatus, setJoinRequestStatus] = useState<Record<string, 'pending' | 'denied' | 'approved'>>({});
  const [receivedRideCode, setReceivedRideCode] = useState<string | null>(null);
  const [currentRide, setCurrentRide] = useState<RideDetails | null>(null);
  const [scheduledRides, setScheduledRides] = useState<RideDetails[]>([]);
  const [isSpectating, setIsSpectating] = useState(false);

  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (error) => {
        console.error("Geolocation error:", error);
        // Fallback location
        setUserLocation({ lat: 37.7749, lng: -122.4194 });
      },
      { enableHighAccuracy: true }
    );
  }, []);
  
  // Effect to handle navigation after receiving a ride code
  useEffect(() => {
    if (receivedRideCode) {
        navigate('joining');
    }
  }, [receivedRideCode]);

  const generateCode = () => Math.floor(100000 + Math.random() * 900000).toString();
  const generateSpectatorCode = () => `LOOK-${Math.floor(1000 + Math.random() * 9000)}`;

  const startInstantRide = useCallback((details: Omit<RideDetails, 'code' | 'isScheduled'>) => {
    if (!profile || !userLocation) return;
    
    const newRideCode = generateCode();
    const newSpectatorCode = generateSpectatorCode();
    setRideCode(newRideCode);
    setSpectatorCode(newSpectatorCode);
    
    const rideData: RideDetails = {
        ...details,
        code: newRideCode,
        spectatorCode: newSpectatorCode,
        isScheduled: false
    };
    setCurrentRide(rideData);
    setIsHost(true);
    setIsSpectating(false);

    const hostRider: Rider = {
      id: 'user',
      name: profile.name,
      icon: profile.icon,
      isHost: true,
      role: 'Host',
      groupId: 'main',
      color: 'bg-green-500',
      position: userLocation,
      status: RiderStatus.Synced,
      distance: 0,
      emergencyContact: profile.emergencyContact,
      skillLevel: profile.skillLevel,
    };

    // Initial Riders generation (simulated)
    const mockNames = ['Liam', 'Olivia', 'Noah', 'Emma', 'Oliver', 'Ava', 'Elijah', 'Charlotte', 'William', 'Sophia'];
    const mockIcons = ['🚴', '🚵', '🏍️', '🛴', '🏃', '🏂', '🏄', '🚣', '🏇', '🧗'];
    
    const newRiders: Rider[] = [hostRider];
    
    // Add dummy riders to groups
    let riderCount = 0;
    
    // Add some to main group
    for(let i=0; i<3; i++) {
        newRiders.push({
            id: `rider-${riderCount++}`,
            name: mockNames[riderCount % mockNames.length],
            icon: mockIcons[riderCount % mockIcons.length],
            isHost: false,
            role: 'Rider',
            groupId: 'main',
            color: 'bg-green-500',
            position: { lat: userLocation.lat + (Math.random() - 0.5) * 0.002, lng: userLocation.lng + (Math.random() - 0.5) * 0.002 },
            status: RiderStatus.Synced,
            distance: Math.floor(Math.random() * 50),
            emergencyContact: '555-0000',
            skillLevel: SkillLevel.Intermediate
        });
    }

    // Add some to sub groups if they exist
    if (rideData.subGroups && rideData.subGroups.length > 0) {
        rideData.subGroups.forEach(group => {
            const groupColor = GROUP_COLORS.find(c => c.id === group.color)?.bg || 'bg-gray-500';
            for(let i=0; i<2; i++) {
                 newRiders.push({
                    id: `rider-${riderCount++}`,
                    name: mockNames[riderCount % mockNames.length],
                    icon: mockIcons[riderCount % mockIcons.length],
                    isHost: false,
                    role: 'Rider',
                    groupId: group.id,
                    color: groupColor,
                    position: { lat: userLocation.lat + (Math.random() - 0.5) * 0.002, lng: userLocation.lng + (Math.random() - 0.5) * 0.002 },
                    status: RiderStatus.Synced,
                    distance: Math.floor(Math.random() * 50),
                    emergencyContact: '555-0000',
                    skillLevel: SkillLevel.Intermediate
                });
            }
        });
    }

    setRiders(newRiders);
    setScreen('hosting');
    setJoinRequests([]);
  }, [profile, userLocation]);

  const scheduleRide = useCallback((details: Omit<RideDetails, 'code' | 'isScheduled'>) => {
      const newRideCode = generateCode();
      const newSpectatorCode = generateSpectatorCode();
      const rideData: RideDetails = {
        ...details,
        code: newRideCode,
        spectatorCode: newSpectatorCode,
        isScheduled: true
      };
      setScheduledRides(prev => [...prev, rideData]);
      setCurrentRide(rideData);
      setScreen('scheduled_confirmation');
  }, []);
  
  const acceptJoinRequest = (request: { id: string; name: string; icon: string }) => {
    if(!userLocation || !currentRide) return;
    
    // Auto assign to a group for balance (Round Robin simplified)
    const groups = ['main', ...currentRide.subGroups.map(g => g.id)];
    const randomGroupIndex = Math.floor(Math.random() * groups.length);
    const assignedGroupId = groups[randomGroupIndex];
    
    let assignedColor = 'bg-green-500';
    if (assignedGroupId !== 'main') {
        const sub = currentRide.subGroups.find(g => g.id === assignedGroupId);
        if (sub) {
             const colorObj = GROUP_COLORS.find(c => c.id === sub.color);
             if (colorObj) assignedColor = colorObj.bg;
        }
    }

    const newRider: Rider = {
        id: request.id,
        name: request.name,
        icon: request.icon,
        isHost: false,
        role: 'Rider',
        groupId: assignedGroupId,
        color: assignedColor,
        position: { lat: userLocation.lat + (Math.random() - 0.5) * 0.001, lng: userLocation.lng + (Math.random() - 0.5) * 0.001 },
        status: RiderStatus.Synced,
        distance: 0,
        emergencyContact: 'Not Provided',
        skillLevel: SkillLevel.Intermediate,
    };
    setRiders(prev => [...prev, newRider]);
    setJoinRequests(prev => prev.filter(r => r.id !== request.id));
  };

  const startRide = () => {
    setScreen('in_ride');
    setIsRideActive(true);
  };
    
  const endRide = () => {
    setScreen('end_ride');
  };

  const discardRide = () => {
    // Reset all ride-related state
    setIsRideActive(false);
    setRiders([]);
    setIsHost(false);
    setRideCode('');
    setSpectatorCode('');
    setJoinRequests([]);
    setCurrentRide(null);
    setIsSpectating(false);
    // Navigate home
    setScreen('home');
  };
  
  const handleSaveRide = (summary: Omit<RideSummary, 'id' | 'date'>) => {
    if (!profile) return;
    const newRide: RideSummary = {
      id: `ride-${Date.now()}`,
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      ...summary,
    };
    setProfile(prev => prev ? { ...prev, rideHistory: [newRide, ...prev.rideHistory] } : null);
    
    // After saving, reset ride state
    setIsRideActive(false);
    setRiders([]);
    setIsHost(false);
    setRideCode('');
    setSpectatorCode('');
    setJoinRequests([]);
    setCurrentRide(null);
    setIsSpectating(false);
  };

  const completeOnboarding = (p: UserProfile) => {
    setProfile(p);
    setScreen('home');
  }

  const handleCreateAccount = (email: string) => {
    setUserEmail(email);
    setScreen('email_verification');
  }

  const handleLoginSuccess = () => {
    setProfile(mockProfile); // Use mock profile for direct login
    setScreen('home');
  }

  const handleJoinSuccess = (mode: 'rider' | 'spectator') => {
    if (!profile || !userLocation) return;
    setIsHost(false);
    setIsRideActive(true);

    if (mode === 'spectator') {
        setIsSpectating(true);
    } else {
        setIsSpectating(false);
    }
    
    // Create a mock ride state for the joining rider
    const hostRider: Rider = {
        id: 'host',
        name: 'Ride Host',
        icon: '👑',
        isHost: true,
        role: 'Host',
        groupId: 'main',
        color: 'bg-green-500',
        position: { 
            lat: userLocation.lat + (Math.random() - 0.5) * 0.001,
            lng: userLocation.lng + (Math.random() - 0.5) * 0.001
        },
        status: RiderStatus.Synced,
        distance: 0,
        emergencyContact: 'Host Contact (555-0000)',
        skillLevel: SkillLevel.Advanced,
    };
    
    const selfRider: Rider = {
        id: 'user',
        name: profile.name,
        icon: profile.icon,
        isHost: false,
        role: mode === 'spectator' ? 'Spectator' : 'Rider',
        groupId: 'main',
        color: mode === 'spectator' ? 'bg-gray-500' : 'bg-green-500',
        position: userLocation,
        status: RiderStatus.Synced,
        distance: 0,
        emergencyContact: profile.emergencyContact,
        skillLevel: profile.skillLevel,
    };

    // Generate some other riders
    const mockNames = ['Liam', 'Olivia', 'Noah', 'Emma', 'Oliver', 'Ava', 'Elijah', 'Charlotte', 'William', 'Sophia'];
    const mockIcons = ['🚴', '🚵', '🏍️', '🛴', '🏃', '🏂', '🏄', '🚣', '🏇', '🧗'];

    const otherRiders: Rider[] = [];
    for (let i = 0; i < 10; i++) {
        let role: RiderRole = 'Rider';
        if (i === 0) role = 'Medic';
        if (i === 1) role = 'Mechanic';

        otherRiders.push({
            id: `rider${i + 2}`,
            name: mockNames[i % mockNames.length],
            icon: mockIcons[i % mockIcons.length],
            isHost: false,
            role: role,
            groupId: 'main',
            color: 'bg-green-500',
            position: { 
                lat: userLocation.lat + (Math.random() - 0.5) * 0.005,
                lng: userLocation.lng + (Math.random() - 0.5) * 0.005 
            },
            status: RiderStatus.Synced,
            distance: 0,
            emergencyContact: `Contact ${i + 1} (555-555-${5555 + i})`,
            skillLevel: SkillLevel.Intermediate,
        });
    }
    
    setRiders([hostRider, selfRider, ...otherRiders]);
    
    // Set mocked codes for the session
    setRideCode('123456'); 
    setSpectatorCode('LOOK-5678');

    setScreen('in_ride');
  };
  
  const handleRequestCode = (rideId: string) => {
    if (!profile) return;
    setJoinRequestStatus(prev => ({ ...prev, [rideId]: 'pending' }));
    setCodeRequests(prev => [...prev, { userId: 'user', userName: profile.name, userIcon: profile.icon, rideId }]);
  };

  const handleSendCode = (requestingUserId: string) => {
    const request = codeRequests.find(r => r.userId === requestingUserId);
    if (request) {
        setJoinRequestStatus(prev => ({ ...prev, [request.rideId]: 'approved' }));
        setReceivedRideCode(rideCode);
        setCodeRequests(prev => prev.filter(r => r.userId !== requestingUserId));
    }
  };
    
  const handleDenyCodeRequest = (requestingUserId: string) => {
      const request = codeRequests.find(r => r.userId === requestingUserId);
      if (request) {
        setJoinRequestStatus(prev => ({ ...prev, [request.rideId]: 'denied' }));
        setCodeRequests(prev => prev.filter(r => r.userId !== requestingUserId));
        setTimeout(() => {
            setJoinRequestStatus(prev => {
                const newState = { ...prev };
                delete newState[request.rideId];
                return newState;
            });
        }, 5000);
      }
  };
  
  const handleDistressSignal = (riderId: string, type: string = "General", details: string = "", medicalInfo?: any) => {
    setRiders(prevRiders =>
        prevRiders.map(r =>
            r.id === riderId ? { ...r, status: RiderStatus.Distress } : r
        )
    );
    console.log(`Distress signal sent: ${type} - ${details}`, medicalInfo);
  };

  const cancelDistressSignal = (riderId: string) => {
      setRiders(prevRiders =>
          prevRiders.map(r =>
              r.id === riderId ? { ...r, status: RiderStatus.Synced } : r
          )
      );
  };

  const handleNavigateTo = (lat: number, lng: number) => {
    alert(`Opening maps to location: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  };
  
  const handleUpdateProfile = (updated: Partial<UserProfile>) => {
      if (profile) {
          setProfile({ ...profile, ...updated });
      }
  }

  const navigate = (s: Screen) => setScreen(s);

  const renderScreen = () => {
    switch (screen) {
      case 'welcome': return <WelcomeScreen onCreateAccount={() => navigate('create_account')} onLogin={() => navigate('login')} onGoogleLogin={() => navigate('onboarding')} />;
      case 'login': return <LoginScreen onLoginSuccess={handleLoginSuccess} onBack={() => navigate('welcome')} />;
      case 'create_account': return <CreateAccountScreen onCreate={handleCreateAccount} onBack={() => navigate('welcome')} />;
      case 'email_verification': return <EmailVerificationScreen email={userEmail} onVerify={() => navigate('onboarding')} />;
      case 'onboarding': return <OnboardingScreen onComplete={completeOnboarding} />;
      case 'home': return <HomeScreen onHost={() => navigate('host_menu')} onJoin={() => navigate('joining')} onNavigate={navigate} isRideActive={isRideActive} onEndRide={endRide} />;
      case 'host_menu': return <HostMenuScreen onRideNow={() => navigate('create_ride_now')} onSchedule={() => navigate('create_ride_schedule')} onBack={() => navigate('home')} />;
      case 'create_ride_now': return <CreateInstantRideScreen onStart={startInstantRide} onBack={() => navigate('host_menu')} defaultName={profile ? `${profile.name}'s Ride` : "My Ride"} />;
      case 'create_ride_schedule': return <CreateScheduledRideScreen onSchedule={scheduleRide} onBack={() => navigate('host_menu')} defaultName={profile ? `${profile.name}'s Ride` : "My Ride"} />;
      case 'scheduled_confirmation': return <ScheduledConfirmationScreen rideDetails={currentRide!} onHome={() => navigate('home')} />;
      case 'hosting': return <HostScreen rideCode={rideCode} spectatorCode={spectatorCode} riders={riders} onStartRide={startRide} joinRequests={joinRequests} onAccept={acceptJoinRequest} onDeny={(id) => setJoinRequests(prev => prev.filter(r => r.id !== id))} codeRequests={codeRequests} onSendCode={handleSendCode} onDenyCodeRequest={handleDenyCodeRequest} rideDetails={currentRide} />;
      case 'joining': return <JoiningScreen onJoinSuccess={handleJoinSuccess} onBack={() => navigate('home')} initialCode={receivedRideCode} clearInitialCode={() => setReceivedRideCode(null)} />;
      case 'in_ride': return <RideScreen riders={riders} setRiders={setRiders} radius={radius} setRadius={setRadius} isHost={isHost} isSpectating={isSpectating} userLocation={userLocation} onDistressSignal={handleDistressSignal} onCancelDistress={cancelDistressSignal} rideCode={rideCode} spectatorCode={spectatorCode} />;
      case 'scan': return <AreaScanScreen userLocation={userLocation} onRequestCode={handleRequestCode} joinRequestStatus={joinRequestStatus} />;
      case 'profile': return <ProfileScreen profile={profile!} onUpdate={handleUpdateProfile} />;
      case 'end_ride': return <EndRideScreen onDiscard={discardRide} onSave={handleSaveRide} onFinish={() => navigate('home')} />;
      case 'emergency': {
        const selfRider = riders.find(r => r.id === 'user');
        return <EmergencyScreen 
            riders={riders}
            userLocation={userLocation}
            isRideActive={isRideActive} 
            onDistress={(type, details, medicalInfo) => handleDistressSignal('user', type, details, medicalInfo)}
            onCancel={() => cancelDistressSignal('user')}
            isDistressed={selfRider?.status === RiderStatus.Distress}
            emergencyContact={profile?.emergencyContact || '911'}
            onNavigateTo={handleNavigateTo}
            profile={profile}
            isSpectator={isSpectating}
        />;
      }
      default: return <HomeScreen onHost={() => navigate('host_menu')} onJoin={() => navigate('joining')} onNavigate={navigate} isRideActive={isRideActive} onEndRide={endRide} />;
    }
  };

  return (
    <div className="h-full w-full max-w-md mx-auto bg-gray-900 flex flex-col antialiased">
      <div className="flex-grow overflow-y-auto no-scrollbar">
        {renderScreen()}
      </div>
      {['home', 'in_ride', 'profile', 'scan', 'emergency'].includes(screen) && <BottomNav activeScreen={screen} onNavigate={navigate} />}
    </div>
  );
};


// --- COMPONENTS --- //

const SlideButton: React.FC<{
    label: string;
    icon: React.ReactNode;
    baseColor?: string;
    activeColor?: string;
    textColor?: string;
    heightClass?: string;
    onConfirm: () => void;
}> = ({ label, icon, baseColor = "bg-gray-700", activeColor = "bg-green-500", textColor = "text-white", heightClass="h-16", onConfirm }) => {
    const [value, setValue] = useState(0);
    const [confirmed, setConfirmed] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    
    const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseInt(e.target.value);
        setValue(val);
        if (val >= 95) {
            setConfirmed(true);
            onConfirm();
            setTimeout(() => {
                setValue(0);
                setConfirmed(false);
            }, 1000);
        }
    };

    const handleEnd = () => {
        if (value < 95) {
            setValue(0);
        }
    };

    return (
        <div className={`relative w-full ${heightClass} rounded-full overflow-hidden select-none transition-colors duration-300 ${confirmed ? activeColor : baseColor}`} ref={containerRef}>
            <div className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none">
                <span className={`font-bold text-lg ${textColor} opacity-80 tracking-wider`}>{confirmed ? 'SENT' : label}</span>
                 {!confirmed && <div className="absolute right-4 animate-pulse"><ChevronRightIcon className="w-6 h-6 text-white/50"/></div>}
            </div>
            <div 
                className={`absolute top-1 left-1 bottom-1 bg-white/20 rounded-full pointer-events-none transition-all duration-75`}
                style={{ width: `${Math.max(4, value)}%` }} 
            />
            <div 
                className={`absolute top-1 bottom-1 aspect-square bg-white rounded-full flex items-center justify-center shadow-md z-10 pointer-events-none transition-all duration-75 ease-out`}
                style={{ left: `calc(${value}% - ${value * 0.6}px)` }}
            >
                <div className={`${confirmed ? 'text-green-600' : 'text-gray-800'}`}>
                    {icon}
                </div>
            </div>
            <input 
                type="range" 
                min="0" 
                max="100" 
                value={value} 
                onChange={handleInput}
                onTouchEnd={handleEnd}
                onMouseUp={handleEnd}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20" 
                disabled={confirmed}
            />
        </div>
    );
};

const EmergencyScreen: React.FC<{
    riders: Rider[];
    userLocation: {lat: number, lng: number} | null;
    isRideActive: boolean;
    onDistress: (type: string, details?: string, medicalInfo?: any) => void;
    onCancel: () => void;
    isDistressed: boolean;
    emergencyContact: string;
    onNavigateTo: (lat: number, lng: number) => void;
    profile: UserProfile | null;
    isSpectator: boolean;
}> = ({ riders, userLocation, isRideActive, onDistress, onCancel, isDistressed, emergencyContact, onNavigateTo, profile, isSpectator }) => {
    const [activeAlert, setActiveAlert] = useState<{type: string, message: string, subMessage?: string} | null>(null);
    const [gasStations, setGasStations] = useState<AreaScanResult[]>([]);
    const [loadingGas, setLoadingGas] = useState(false);
    const [medicalDetails, setMedicalDetails] = useState('');

    const medic = useMemo(() => riders.find(r => r.role === 'Medic'), [riders]);
    const mechanic = useMemo(() => riders.find(r => r.role === 'Mechanic'), [riders]);
    const host = useMemo(() => riders.find(r => r.isHost), [riders]);

    if (isSpectator) {
        return (
            <div className="p-6 animate-fade-in flex flex-col h-full items-center justify-center text-center">
                 <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 w-full max-w-sm">
                    <EyeIcon className="w-12 h-12 mx-auto text-blue-400 mb-4" />
                    <h2 className="text-xl font-bold text-gray-300 mb-2">Spectator Mode</h2>
                    <p className="text-gray-500 text-sm mb-6">You are viewing this ride as a spectator. Emergency alerts are disabled.</p>
                     <a href="tel:911" className="block w-full bg-red-900/50 hover:bg-red-900/70 text-red-300 font-bold py-4 rounded-lg border border-red-900 transition flex items-center justify-center gap-3">
                        <span className="text-2xl">🚑</span>
                        <span>Call 911</span>
                    </a>
                </div>
            </div>
        );
    }

    const handleEmergency = () => {
        const medicalInfoPayload = profile ? {
            conditions: profile.medicalConditions,
            other: profile.otherInfo,
            contact: profile.emergencyContact
        } : undefined;
        
        const fullDetails = medicalDetails ? `Details: ${medicalDetails}` : '';

        onDistress("Medical Emergency", fullDetails, medicalInfoPayload);
        setActiveAlert({
            type: 'medical',
            message: 'Notifying Emergency Services...',
            subMessage: medic ? `Alerting Group Medic: ${medic.name}` : 'No Group Medic assigned.'
        });
    };

    const handleLost = () => {
        onDistress("Lost");
        if (host) {
            setActiveAlert({
                type: 'lost',
                message: 'Alert Sent to Host',
                subMessage: 'Providing directions to host location...'
            });
            setTimeout(() => {
                onNavigateTo(host.position.lat, host.position.lng);
            }, 2000);
        } else {
             setActiveAlert({
                type: 'lost',
                message: 'Alert Sent to Group',
                subMessage: 'Stay put.'
            });
        }
    };

    const handleGas = async () => {
        onDistress("Low Fuel");
        setActiveAlert({ type: 'gas', message: 'Notifying Host...', subMessage: 'Searching for nearby gas stations...' });
        setLoadingGas(true);
        
        if (userLocation) {
             try {
                const results = await scanArea("Gas station", userLocation);
                setGasStations(results.slice(0, 3));
                setLoadingGas(false);
            } catch (e) {
                setLoadingGas(false);
                setGasStations([]);
            }
        } else {
            setLoadingGas(false);
        }
    };

    const handleMechanical = () => {
        onDistress("Mechanical Issue");
        setActiveAlert({
            type: 'mechanical',
            message: mechanic ? `Notifying Mechanic: ${mechanic.name}` : 'Alerting Group',
            subMessage: 'Stay safely on the side of the road.'
        });
    };

    const handleStationSelect = (station: AreaScanResult) => {
        console.log(`User heading to ${station.title}`);
        alert(`Host notified: Heading to ${station.title}`);
    };

    if (!isRideActive) {
         return (
            <div className="p-6 animate-fade-in flex flex-col h-full items-center justify-center text-center">
                 <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 w-full max-w-sm">
                    <WarningIcon className="w-12 h-12 mx-auto text-gray-500 mb-4" />
                    <h2 className="text-xl font-bold text-gray-300 mb-2">No Active Ride</h2>
                    <p className="text-gray-500 text-sm mb-6">Emergency features are optimized for active ride sessions.</p>
                    
                    <a href="tel:911" className="block w-full bg-red-900/50 hover:bg-red-900/70 text-red-300 font-bold py-4 rounded-lg border border-red-900 transition flex items-center justify-center gap-3">
                        <span className="text-2xl">🚑</span>
                        <span>Call 911</span>
                    </a>
                </div>
            </div>
         );
    }

    return (
        <div className="p-6 animate-fade-in flex flex-col h-full relative overflow-y-auto">
             <h1 className="text-3xl font-bold text-red-500 mb-2 tracking-wider text-center">EMERGENCY</h1>
             <p className="text-gray-400 mb-6 text-center text-sm">Slide to activate distress signal</p>

            {isDistressed && activeAlert ? (
                <div className="flex-grow flex flex-col items-center justify-center text-center space-y-6">
                     <div className={`p-6 rounded-full ${activeAlert.type === 'medical' ? 'bg-red-500/20 text-red-500' : 'bg-yellow-500/20 text-yellow-500'} animate-pulse`}>
                        {activeAlert.type === 'medical' && <FirstAidIcon className="w-16 h-16"/>}
                        {activeAlert.type === 'lost' && <MapPinIcon className="w-16 h-16"/>}
                        {activeAlert.type === 'gas' && <FuelIcon className="w-16 h-16"/>}
                        {activeAlert.type === 'mechanical' && <WrenchIcon className="w-16 h-16"/>}
                     </div>
                     
                     <div>
                         <h2 className="text-2xl font-bold text-white mb-2">{activeAlert.message}</h2>
                         <p className="text-gray-400">{activeAlert.subMessage}</p>
                     </div>

                     {activeAlert.type === 'medical' && (
                         <div className="w-full max-w-xs space-y-3 mt-4">
                            {profile && (profile.medicalConditions || profile.otherInfo) && (
                                <div className="text-left bg-gray-800 p-4 rounded-lg border border-gray-700 text-sm">
                                    <p className="text-gray-500 mb-1">Shared with Host:</p>
                                    {profile.medicalConditions && <p><span className="text-red-400 font-bold">Condition:</span> {profile.medicalConditions}</p>}
                                    {profile.otherInfo && <p><span className="text-blue-400 font-bold">Info:</span> {profile.otherInfo}</p>}
                                </div>
                            )}
                            <a href="tel:911" className="block w-full bg-red-600 text-white font-bold py-3 rounded-lg">Call 911</a>
                            <a href={`tel:${emergencyContact}`} className="block w-full bg-gray-700 text-white font-bold py-3 rounded-lg">Call Emergency Contact</a>
                         </div>
                     )}

                     {activeAlert.type === 'gas' && (
                         <div className="w-full mt-4">
                             {loadingGas ? <SpinnerIcon className="w-8 h-8 mx-auto text-green-400"/> : (
                                 <div className="space-y-3 text-left">
                                     {gasStations.length > 0 ? <p className="text-sm text-gray-400 text-center">Select a station to notify host:</p> : <p className="text-sm text-gray-400 text-center">No stations found nearby.</p>}
                                     {gasStations.map((station, i) => (
                                         <button key={i} onClick={() => handleStationSelect(station)} className="w-full bg-gray-800 p-3 rounded-lg flex justify-between items-center hover:bg-gray-700 border border-gray-700">
                                             <span className="font-bold text-sm">{station.title}</span>
                                             <ChevronRightIcon className="w-5 h-5 text-gray-500"/>
                                         </button>
                                     ))}
                                 </div>
                             )}
                         </div>
                     )}

                     <button 
                        onClick={() => {
                            onCancel();
                            setActiveAlert(null);
                            setGasStations([]);
                        }}
                        className="w-full max-w-xs bg-gray-800 hover:bg-gray-700 text-white font-bold py-4 rounded-lg mt-8 border border-gray-600"
                    >
                        CANCEL SIGNAL
                    </button>
                </div>
            ) : (
                <div className="space-y-5 flex-grow flex flex-col justify-center">
                    {/* Medical Section */}
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-red-400 uppercase ml-1">Medical Emergency</label>
                         <textarea 
                            value={medicalDetails}
                            onChange={e => setMedicalDetails(e.target.value)}
                            placeholder="Add critical details (e.g. Injury type)..."
                            rows={1}
                            className="w-full bg-gray-800/50 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500 resize-none"
                        />
                        <SlideButton 
                            label="SLIDE FOR MEDICAL" 
                            icon={<FirstAidIcon className="w-10 h-10"/>} 
                            baseColor="bg-red-900/60 border border-red-800" 
                            activeColor="bg-red-600" 
                            heightClass="h-24"
                            onConfirm={handleEmergency} 
                        />
                        <p className="text-[10px] text-gray-500 text-center">Profile medical info will be shared automatically.</p>
                    </div>

                    <SlideButton label="I am Lost" icon={<MapPinIcon className="w-8 h-8"/>} baseColor="bg-blue-900/40 border border-blue-900" activeColor="bg-blue-600" onConfirm={handleLost} />
                    <SlideButton label="Low Fuel" icon={<FuelIcon className="w-8 h-8"/>} baseColor="bg-orange-900/40 border border-orange-900" activeColor="bg-orange-600" onConfirm={handleGas} />
                    <SlideButton label="Mechanical Failure" icon={<WrenchIcon className="w-8 h-8"/>} baseColor="bg-gray-800 border border-gray-600" activeColor="bg-yellow-600" textColor="text-gray-300" onConfirm={handleMechanical} />
                </div>
            )}
        </div>
    );
}

// ... (WelcomeScreen, CreateAccountScreen, EmailVerificationScreen, LoginScreen, OnboardingScreen remain unchanged)

const WelcomeScreen: React.FC<{ onCreateAccount: () => void, onLogin: () => void, onGoogleLogin: () => void }> = ({ onCreateAccount, onLogin, onGoogleLogin }) => {
  return (
    <div className="min-h-full flex flex-col justify-between p-6 text-center bg-gray-900 text-white">
      <div className="flex-grow flex flex-col items-center justify-center">
        <LogoIcon />
        <h1 className="text-5xl font-extrabold mt-4 bg-clip-text text-transparent bg-gradient-to-r from-green-400 to-blue-500">VICINITI</h1>
        <p className="text-lg text-gray-300 mt-2">Stay together, ride safer.</p>
      </div>
      <div className="space-y-4">
        <button onClick={onCreateAccount} className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out transform hover:scale-105 shadow-md shadow-green-500/20">Create Account</button>
        <button onClick={onLogin} className="w-full bg-gray-700 hover:bg-gray-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out transform hover:scale-105">Log In</button>
        <div className="flex items-center">
            <div className="flex-grow border-t border-gray-700"></div>
            <span className="flex-shrink mx-4 text-gray-500 text-xs font-semibold">OR</span>
            <div className="flex-grow border-t border-gray-700"></div>
        </div>
        <button onClick={onGoogleLogin} className="w-full bg-white text-gray-700 font-semibold py-3 px-4 rounded-lg flex items-center justify-center transition duration-300 ease-in-out transform hover:scale-105 hover:bg-gray-100 shadow">
          <GoogleIcon /> Continue with Google
        </button>
        <div className="text-xs text-gray-500 pt-2">By continuing, you agree to our Terms of Service.</div>
      </div>
    </div>
  );
};

const CreateAccountScreen: React.FC<{onCreate: (email: string) => void, onBack: () => void}> = ({onCreate, onBack}) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (password !== confirmPassword) { alert("Passwords don't match!"); return; }
        onCreate(email);
    }
    return (
        <div className="p-6 animate-fade-in">
             <button onClick={onBack} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6"><BackIcon /> Back</button>
            <h1 className="text-3xl font-bold text-green-400 mb-6">Create New Account</h1>
            <form onSubmit={handleSubmit} className="space-y-4">
                 <div><label className="block text-sm font-medium text-gray-400 mb-1">Email Address</label><div><input type="email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="name@example.com"/></div></div>
                 <div><label className="block text-sm font-medium text-gray-400 mb-1">Password</label><div><input type="password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="••••••••"/></div></div>
                 <div><label className="block text-sm font-medium text-gray-400 mb-1">Confirm Password</label><div><input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="••••••••"/></div></div>
                <button type="submit" className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300 mt-6 !mb-4">Create Account</button>
            </form>
        </div>
    );
};

const EmailVerificationScreen: React.FC<{email: string, onVerify: () => void}> = ({email, onVerify}) => {
    const [code, setCode] = useState('');
    const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); onVerify(); }
    return (
        <div className="p-6 text-center animate-fade-in flex flex-col h-full justify-center">
            <h1 className="text-3xl font-bold text-green-400 mb-4">Check Your Email</h1>
            <p className="text-gray-400 mb-6">We've sent a 6-digit verification code to <br/><strong className="text-white">{email}</strong></p>
            <form onSubmit={handleSubmit} className="space-y-4">
                <input type="text" value={code} onChange={e => setCode(e.target.value)} maxLength={6} className="w-full bg-gray-800 border border-gray-700 rounded-lg p-4 text-center text-2xl tracking-[0.5em] font-mono focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="_ _ _ _ _ _" required />
                <button type="submit" className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300">Verify Email</button>
            </form>
            <button className="text-sm text-gray-400 hover:text-white mt-4">Didn't get a code? Resend</button>
        </div>
    );
}

const LoginScreen: React.FC<{onLoginSuccess: () => void, onBack: () => void}> = ({onLoginSuccess, onBack}) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); onLoginSuccess(); }
    return (
        <div className="p-6 animate-fade-in">
            <button onClick={onBack} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6"><BackIcon /> Back</button>
            <h1 className="text-3xl font-bold text-green-400 mb-6">Welcome Back</h1>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Email Address</label><div><input type="email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="name@example.com"/></div></div>
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Password</label><div><input type="password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="••••••••"/></div></div>
                <button type="submit" className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300 mt-6 !mb-4">Log In</button>
            </form>
        </div>
    );
};

const OnboardingScreen: React.FC<{onComplete: (profile: UserProfile) => void}> = ({onComplete}) => {
    const [name, setName] = useState('');
    const [icon, setIcon] = useState('🚴‍♂️');
    const [bikeType, setBikeType] = useState('');
    const [iconSearch, setIconSearch] = useState('');
    const allIcons = useMemo(() => [
        { i: '🚴‍♂️', k: ['bike', 'man', 'cycling', 'road', 'bicycle'] }, { i: '🚵‍♀️', k: ['bike', 'woman', 'mountain', 'mtb', 'bicycle'] }, { i: '🏍️', k: ['motorcycle', 'moto', 'bike'] },
        { i: '🏎️', k: ['race', 'car', 'fast', 'f1'] }, { i: '🚀', k: ['rocket', 'space', 'fast'] }, { i: '🛴', k: ['scooter', 'kick'] }, { i: '🛹', k: ['skateboard', 'skate'] },
        { i: '🏃', k: ['run', 'person', 'jogging', 'running'] }, { i: '🏂', k: ['snowboard', 'winter', 'sport', 'snow'] }, { i: '🏄', k: ['surf', 'water', 'wave', 'surfing'] },
        { i: '🚣', k: ['boat', 'rowing', 'water'] }, { i: '🧗', k: ['climbing', 'rock', 'person', 'hike'] }, { i: '🤸', k: ['gymnastics', 'person', 'cartwheel'] },
        { i: '🧘', k: ['yoga', 'meditation', 'person'] }, { i: '🧑‍🚀', k: ['astronaut', 'space', 'person', 'rocket'] }, { i: '🧑‍🚒', k: ['firefighter', 'person', 'fire'] },
        { i: '🧑‍🎨', k: ['artist', 'person', 'paint'] }, { i: '🧑‍💻', k: ['developer', 'code', 'computer', 'person', 'hacker'] }, { i: '🧑‍🎤', k: ['singer', 'music', 'person', 'star'] },
        { i: '🦸', k: ['superhero', 'hero', 'person', 'cape'] }, { i: '🦹', k: ['villain', 'evil', 'person'] },
        { i: '🤖', k: ['robot', 'bot', 'android', 'ai'] }, { i: '👻', k: ['ghost', 'scary', 'halloween', 'boo'] }, { i: '👽', k: ['alien', 'space', 'ufo', 'et'] },
        { i: '🦊', k: ['fox', 'animal', 'orange'] }, { i: '🐻', k: ['bear', 'animal', 'grizzly'] }, { i: '🐼', k: ['panda', 'animal', 'bear', 'bamboo'] },
        { i: '🦁', k: ['lion', 'animal', 'cat', 'king'] }, { i: '🦄', k: ['unicorn', 'fantasy', 'horse', 'magic'] }, { i: '🐉', k: ['dragon', 'fantasy', 'lizard', 'fire'] },
        { i: '🐢', k: ['turtle', 'slow', 'animal', 'shell'] }, { i: '🐰', k: ['rabbit', 'bunny', 'animal', 'fast'] }, { i: '⚡️', k: ['lightning', 'fast', 'thunder', 'bolt'] },
        { i: '🔥', k: ['fire', 'hot', 'flame'] }, { i: '⭐', k: ['star', 'gold', 'shiny'] }
    ], []);
    const filteredIcons = useMemo(() => {
        if (!iconSearch) { return allIcons.slice(0, 15); }
        const searchLower = iconSearch.toLowerCase();
        return allIcons.filter(iconData => iconData.k.some(keyword => keyword.includes(searchLower)) || iconData.i.includes(searchLower));
    }, [iconSearch, allIcons]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onComplete({ name, icon, bikeType, emergencyContact: 'Not set', skillLevel: SkillLevel.Intermediate, rideHistory: [] });
    }
    return (
        <div className="p-6 animate-fade-in">
            <h1 className="text-3xl font-bold text-green-400 mb-6">Create Your Profile</h1>
            <form onSubmit={handleSubmit} className="space-y-6">
                <div><label className="block text-sm font-medium text-gray-400 mb-1">Rider Name</label><input type="text" value={name} onChange={e => setName(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. Alex"/></div>
                 <div><label className="block text-sm font-medium text-gray-400 mb-2">Profile Icon</label><div className="flex items-center bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus-within:ring-2 focus-within:ring-green-500 focus-within:border-green-500"><ScanIcon className="w-5 h-5 text-gray-500" /><input type="text" value={iconSearch} onChange={e => setIconSearch(e.target.value)} className="w-full bg-transparent ml-2 outline-none" placeholder="Search for an icon (e.g. bike, car, robot)"/></div><div className="flex flex-wrap gap-2 mt-3 max-h-32 overflow-y-auto">{filteredIcons.map(iconData => (<button key={iconData.i} type="button" onClick={() => setIcon(iconData.i)} className={`text-3xl p-2 rounded-lg transition ${icon === iconData.i ? 'bg-green-500/30 ring-2 ring-green-400' : 'bg-gray-800 hover:bg-gray-700'}`}>{iconData.i}</button>))}{filteredIcons.length === 0 && <p className="text-gray-500 text-sm p-2">No icons found.</p>}</div></div>
                <div><label className="block text-sm font-medium text-gray-400 mb-1">What are you riding?</label><input type="text" value={bikeType} onChange={e => setBikeType(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. Road Bike, Skateboard, Onewheel"/></div>
                <button type="submit" className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300">Let's Ride!</button>
            </form>
        </div>
    );
};

const HostMenuScreen: React.FC<{ onRideNow: () => void, onSchedule: () => void, onBack: () => void }> = ({ onRideNow, onSchedule, onBack }) => (
    <div className="p-6 flex flex-col h-full justify-center items-center animate-fade-in">
        <button onClick={onBack} className="absolute top-6 left-6 flex items-center gap-2 text-gray-400 hover:text-white">
            <BackIcon /> Back
        </button>
        <h1 className="text-3xl font-bold mb-8">Host a Ride</h1>
        <div className="w-full space-y-6">
            <button onClick={onRideNow} className="w-full bg-green-500 text-white p-6 rounded-xl shadow-lg shadow-green-500/20 transition transform hover:scale-105 flex items-center justify-between group">
                <div className="flex items-center gap-4">
                    <div className="bg-green-600 p-3 rounded-full"><GroupRideIcon className="w-8 h-8" /></div>
                    <div className="text-left">
                        <span className="block text-xl font-bold">Ride Now</span>
                        <span className="text-sm text-green-100">Start a live session immediately</span>
                    </div>
                </div>
                <BackIcon className="w-6 h-6 transform rotate-180 opacity-0 group-hover:opacity-100 transition" />
            </button>

            <button onClick={onSchedule} className="w-full bg-gray-700 text-white p-6 rounded-xl shadow-lg shadow-gray-700/20 transition transform hover:scale-105 flex items-center justify-between group">
                <div className="flex items-center gap-4">
                     <div className="bg-gray-600 p-3 rounded-full"><CalendarIcon className="w-8 h-8" /></div>
                    <div className="text-left">
                        <span className="block text-xl font-bold">Schedule Ride</span>
                        <span className="text-sm text-gray-300">Plan a future meetup</span>
                    </div>
                </div>
                <BackIcon className="w-6 h-6 transform rotate-180 opacity-0 group-hover:opacity-100 transition" />
            </button>
        </div>
    </div>
);

const SubHostInput: React.FC<{ subGroups: SubGroup[], onAdd: () => void, onRemove: (id: string) => void, onUpdateName: (id: string, name: string) => void }> = ({ subGroups, onAdd, onRemove, onUpdateName }) => {
    return (
        <div className="space-y-3 mt-4 border-t border-gray-700 pt-4">
             <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-gray-300">Sub-Hosts (Groups)</label>
                <button 
                    type="button"
                    onClick={onAdd} 
                    disabled={subGroups.length >= 4}
                    className="text-xs bg-gray-700 hover:bg-gray-600 disabled:opacity-50 px-2 py-1 rounded text-white flex items-center gap-1"
                >
                    <PlusIcon className="w-4 h-4"/> Add Group
                </button>
            </div>
            {subGroups.length === 0 && <p className="text-xs text-gray-500 italic">No sub-groups added. Max 4 groups (20 riders each).</p>}
            {subGroups.map((group, index) => {
                const colorObj = GROUP_COLORS.find(c => c.id === group.color);
                return (
                    <div key={group.id} className="flex items-center gap-2 animate-fade-in">
                        <div className={`w-8 h-8 rounded-full flex-shrink-0 ${colorObj?.bg} flex items-center justify-center text-xs font-bold text-white border border-gray-600`}>
                            {index + 1}
                        </div>
                        <input 
                            type="text" 
                            value={group.name} 
                            onChange={(e) => onUpdateName(group.id, e.target.value)}
                            className="flex-grow bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:ring-1 focus:ring-gray-500 outline-none"
                            placeholder={`Group ${index + 1} Name`}
                        />
                         <div className="text-xs text-gray-500 whitespace-nowrap">Cap: 20</div>
                        <button type="button" onClick={() => onRemove(group.id)} className="p-2 text-red-500 hover:bg-gray-800 rounded-full">
                            <MinusIcon className="w-4 h-4" />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}


const CreateInstantRideScreen: React.FC<{ onStart: (details: Omit<RideDetails, 'code'|'isScheduled'>) => void, onBack: () => void, defaultName: string }> = ({ onStart, onBack, defaultName }) => {
    const [name, setName] = useState(defaultName);
    const [description, setDescription] = useState('');
    const [destination, setDestination] = useState('');
    const [subGroups, setSubGroups] = useState<SubGroup[]>([]);

    const handleAddSubGroup = () => {
        if (subGroups.length >= 4) return;
        const colorId = GROUP_COLORS[subGroups.length].id;
        const newGroup: SubGroup = {
            id: `sub-${Date.now()}`,
            name: `Group ${GROUP_COLORS[subGroups.length].name}`,
            color: colorId,
            code: Math.floor(100000 + Math.random() * 900000).toString(),
            capacity: 20
        };
        setSubGroups([...subGroups, newGroup]);
    };

    const handleRemoveSubGroup = (id: string) => {
        setSubGroups(subGroups.filter(g => g.id !== id));
    };
    
    const handleUpdateGroupName = (id: string, newName: string) => {
         setSubGroups(subGroups.map(g => g.id === id ? {...g, name: newName} : g));
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onStart({
            name,
            description,
            destination: destination || undefined,
            subGroups
        });
    };

    return (
        <div className="p-6 animate-fade-in">
             <button onClick={onBack} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6">
                <BackIcon /> Back
            </button>
            <h1 className="text-3xl font-bold text-green-400 mb-6">Ride Details</h1>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Ride Name</label>
                    <input type="text" value={name} onChange={e => setName(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. Sunday Morning Spin"/>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Description (Optional)</label>
                    <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="Route info, pace, etc."/>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Destination (Optional)</label>
                    <input type="text" value={destination} onChange={e => setDestination(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. The Coffee Spot"/>
                </div>
                
                <SubHostInput subGroups={subGroups} onAdd={handleAddSubGroup} onRemove={handleRemoveSubGroup} onUpdateName={handleUpdateGroupName} />
                
                <div className="pt-4 text-sm text-gray-500 flex gap-2">
                     <MapPinIcon className="w-5 h-5 text-green-500" />
                     Starting Point will be your current location.
                </div>

                <button type="submit" className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-4 text-lg rounded-lg transition duration-300 mt-8 shadow-lg shadow-green-500/20">
                    Start Session
                </button>
            </form>
        </div>
    );
};

const CreateScheduledRideScreen: React.FC<{ onSchedule: (details: Omit<RideDetails, 'code'|'isScheduled'>) => void, onBack: () => void, defaultName: string }> = ({ onSchedule, onBack, defaultName }) => {
    const [name, setName] = useState(defaultName);
    const [description, setDescription] = useState('');
    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [startLocation, setStartLocation] = useState('');
    const [subGroups, setSubGroups] = useState<SubGroup[]>([]);

    const handleAddSubGroup = () => {
        if (subGroups.length >= 4) return;
        const colorId = GROUP_COLORS[subGroups.length].id;
        const newGroup: SubGroup = {
            id: `sub-${Date.now()}`,
            name: `Group ${GROUP_COLORS[subGroups.length].name}`,
            color: colorId,
            code: Math.floor(100000 + Math.random() * 900000).toString(),
            capacity: 20
        };
        setSubGroups([...subGroups, newGroup]);
    };

    const handleRemoveSubGroup = (id: string) => {
        setSubGroups(subGroups.filter(g => g.id !== id));
    };
    
    const handleUpdateGroupName = (id: string, newName: string) => {
         setSubGroups(subGroups.map(g => g.id === id ? {...g, name: newName} : g));
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onSchedule({
            name,
            description,
            date,
            time,
            startLocation,
            subGroups
        });
    };

    return (
         <div className="p-6 animate-fade-in">
             <button onClick={onBack} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6">
                <BackIcon /> Back
            </button>
            <h1 className="text-3xl font-bold text-white mb-6">Schedule Ride</h1>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Ride Name</label>
                    <input type="text" value={name} onChange={e => setName(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. Weekend Warrior"/>
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">Date</label>
                        <input type="date" value={date} onChange={e => setDate(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none scheme-dark"/>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">Time</label>
                        <input type="time" value={time} onChange={e => setTime(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none scheme-dark"/>
                    </div>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Meeting Point</label>
                    <input type="text" value={startLocation} onChange={e => setStartLocation(e.target.value)} required className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. Central Park Entrance"/>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Description</label>
                    <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="Details for the group..."/>
                </div>

                <SubHostInput subGroups={subGroups} onAdd={handleAddSubGroup} onRemove={handleRemoveSubGroup} onUpdateName={handleUpdateGroupName} />

                <button type="submit" className="w-full bg-blue-500 hover:bg-blue-600 text-white font-bold py-4 text-lg rounded-lg transition duration-300 mt-8 shadow-lg shadow-blue-500/20">
                    Create & Get Code
                </button>
            </form>
        </div>
    );
};

const ScheduledConfirmationScreen: React.FC<{ rideDetails: RideDetails, onHome: () => void }> = ({ rideDetails, onHome }) => (
    <div className="p-6 flex flex-col h-full justify-center items-center animate-fade-in text-center">
        <div className="bg-green-500/20 p-4 rounded-full mb-6">
            <CalendarIcon className="w-16 h-16 text-green-400" />
        </div>
        <h1 className="text-3xl font-bold text-white mb-2">Ride Scheduled!</h1>
        <p className="text-gray-400 mb-8">Your ride has been created successfully.</p>
        
        <div className="bg-gray-800 p-6 rounded-xl w-full mb-6 border border-gray-700">
            <p className="text-sm text-gray-400 uppercase tracking-wide font-semibold mb-2">Main Ride Code</p>
            <div className="text-5xl font-mono font-bold text-white tracking-widest mb-4">{rideDetails.code}</div>
            
            {rideDetails.subGroups && rideDetails.subGroups.length > 0 && (
                 <div className="mb-4 space-y-2 border-t border-gray-700 pt-4">
                    <p className="text-xs text-gray-400 uppercase font-semibold">Sub-Group Codes</p>
                    {rideDetails.subGroups.map(g => {
                        const color = GROUP_COLORS.find(c => c.id === g.color);
                        return (
                             <div key={g.id} className="flex justify-between items-center bg-gray-900/50 p-2 rounded">
                                <div className="flex items-center gap-2">
                                    <div className={`w-3 h-3 rounded-full ${color?.bg}`}></div>
                                    <span className="text-sm font-medium text-gray-300">{g.name}</span>
                                </div>
                                <span className="font-mono font-bold text-gray-200 tracking-wider">{g.code}</span>
                             </div>
                        )
                    })}
                </div>
            )}

             {rideDetails.spectatorCode && (
                 <div className="mb-4 pt-4 border-t border-gray-700">
                    <p className="text-sm text-gray-400 uppercase tracking-wide font-semibold mb-1">Spectator Code</p>
                    <div className="text-2xl font-mono font-bold text-blue-300 tracking-wider">{rideDetails.spectatorCode}</div>
                </div>
            )}

            <div className="border-t border-gray-700 pt-4 space-y-3 text-left">
                <div>
                    <span className="text-gray-500 text-xs block">RIDE NAME</span>
                    <span className="font-semibold">{rideDetails.name}</span>
                </div>
                <div className="flex justify-between">
                    <div>
                        <span className="text-gray-500 text-xs block">DATE</span>
                        <span className="font-semibold">{rideDetails.date}</span>
                    </div>
                    <div className="text-right">
                        <span className="text-gray-500 text-xs block">TIME</span>
                        <span className="font-semibold">{rideDetails.time}</span>
                    </div>
                </div>
                 <div>
                    <span className="text-gray-500 text-xs block">MEET UP AT</span>
                    <span className="font-semibold">{rideDetails.startLocation}</span>
                </div>
            </div>
        </div>
        
        <button className="w-full flex items-center justify-center gap-2 bg-gray-700 hover:bg-gray-600 text-white font-bold py-3 px-4 rounded-lg transition mb-3">
            <ShareIcon /> Share Details
        </button>
        
        <button onClick={onHome} className="text-gray-400 hover:text-white py-2">
            Return Home
        </button>
    </div>
);

const HomeScreen: React.FC<{ onHost: () => void, onJoin: () => void, onNavigate: (s: Screen) => void, isRideActive: boolean, onEndRide: () => void }> = ({ onHost, onJoin, onNavigate, isRideActive, onEndRide }) => (
  <div className="p-6 flex flex-col h-full justify-center items-center text-center animate-fade-in">
    <LogoIcon />
    <h1 className="text-4xl font-bold mt-4">{isRideActive ? 'Ride in Progress' : 'Start Your Ride'}</h1>
    <p className="text-gray-400 mb-12">{isRideActive ? 'Finish your current ride to start a new one.' : 'Host a new ride or join an existing one.'}</p>
    <div className="w-full space-y-4 mb-16">
      {isRideActive ? (
          <button onClick={onEndRide} className="w-full bg-red-500 text-white font-bold py-6 text-2xl rounded-xl shadow-lg shadow-red-500/20 transition transform hover:scale-105">End Ride</button>
      ) : (
        <>
          <button onClick={onHost} className="w-full bg-green-500 text-white font-bold py-6 text-2xl rounded-xl shadow-lg shadow-green-500/20 transition transform hover:scale-105">Host Ride</button>
          <button onClick={onJoin} className="w-full bg-gray-700 text-white font-bold py-6 text-2xl rounded-xl shadow-lg shadow-gray-700/20 transition transform hover:scale-105">Join Ride</button>
          <button onClick={onJoin} className="text-sm text-gray-400 hover:text-white underline mt-2">Have a spectator code?</button>
        </>
      )}
    </div>
    <div className="grid grid-cols-2 gap-4 w-full">
      <button onClick={() => onNavigate('profile')} className="flex flex-col items-center justify-center p-4 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition"><UserIcon /><span>Profile</span></button>
      <button onClick={() => onNavigate('scan')} className="flex flex-col items-center justify-center p-4 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition"><ScanIcon /><span>Scan Area</span></button>
    </div>
  </div>
);

const AreaScanScreen: React.FC<{
    userLocation: {lat: number, lng: number} | null;
    onRequestCode: (rideId: string) => void;
    joinRequestStatus: Record<string, 'pending' | 'denied' | 'approved'>;
}> = ({ userLocation, onRequestCode, joinRequestStatus }) => {
    const [results, setResults] = useState<AreaScanResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [activeCategory, setActiveCategory] = useState('');
    const [scanView, setScanView] = useState<'poi' | 'rides'>('poi');

    const handleScan = async (category: string, query?: string) => {
        setActiveCategory(category);
        if (category === 'Rides') { setScanView('rides'); setResults([]); setError(null); setLoading(false); return; }
        if (!query) return;
        setScanView('poi');
        if (!userLocation) { setError("Could not get your location."); return; }
        setLoading(true); setError(null); setResults([]);
        try { const scanResults = await scanArea(query, userLocation); setResults(scanResults); } catch (e: any) { setError(e.message || "An unknown error occurred."); } finally { setLoading(false); }
    };
    const categories = [ { name: 'Rides', query: undefined, icon: <GroupRideIcon /> }, { name: 'Bike Shops', query: 'Find bicycle repair shops', icon: <BikeShopIcon /> }, { name: 'Cafes', query: 'Find cafes or coffee shops', icon: <CafeIcon /> }, { name: 'Restrooms', query: 'Find public restrooms', icon: <RestroomIcon /> }, { name: 'Viewpoints', query: 'Find scenic viewpoints', icon: <ViewPointIcon /> }, ];
    const getButtonState = (rideId: string) => {
        const status = joinRequestStatus[rideId];
        if (status === 'pending') return { text: 'Request Sent...', disabled: true };
        if (status === 'approved') return { text: 'Approved!', disabled: true, className: 'bg-green-500' };
        if (status === 'denied') return { text: 'Request Denied', disabled: true, className: 'bg-red-500' };
        return { text: 'Request to Join', disabled: false };
    };

    return (
        <div className="p-4 animate-fade-in pb-20">
            <div className="flex items-center mb-6"><h1 className="text-3xl font-bold text-green-400">Area Scan</h1></div>
            <p className="text-gray-400 mb-4">Discover points of interest or join rides near you.</p>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 mb-6">
                {categories.map(cat => (<button key={cat.name} onClick={() => handleScan(cat.name, cat.query)} disabled={loading} className={`flex flex-col items-center justify-center p-3 rounded-lg transition space-y-2 ${activeCategory === cat.name ? 'bg-green-500/30' : 'bg-gray-800 hover:bg-gray-700'} disabled:opacity-50`}>{cat.icon}<span className="text-xs text-center">{cat.name}</span></button>))}
            </div>
            {loading && <div className="text-center p-8"><SpinnerIcon className="w-12 h-12 mx-auto text-green-400" /><p className="mt-4">Scanning area...</p></div>}
            {error && <div className="bg-red-500/20 border border-red-500 text-red-300 p-4 rounded-lg">{error}</div>}
            {scanView === 'poi' && (<div className="space-y-4">{results.map((result, index) => (<div key={index} className="bg-gray-800 p-4 rounded-lg border border-gray-700"><h3 className="text-lg font-bold text-green-300">{result.title}</h3><p className="text-gray-300 mt-1">{result.description}</p>{result.sources.length > 0 && (<div className="mt-3">{result.sources.map((source, sIndex) => (<a key={sIndex} href={source.uri} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-400 hover:underline"><MapPinIcon className="w-3 h-3"/> {source.title || 'View on Map'}</a>))}</div>)}</div>))}</div>)}
            {scanView === 'rides' && (<div className="space-y-4">{mockPublicRides.map((ride) => { const buttonState = getButtonState(ride.id); return (<div key={ride.id} className="bg-gray-800 p-4 rounded-lg border border-gray-700 flex items-center gap-4"><div className="text-4xl w-12 h-12 bg-gray-700 rounded-full flex items-center justify-center flex-shrink-0">{ride.hostIcon}</div><div className="flex-grow"><h3 className="font-bold text-white">{ride.hostName}'s Ride</h3><div className="text-sm text-gray-400 flex flex-wrap gap-x-3"><span>{ride.skillLevel}</span><span>{ride.riderCount} / {ride.riderCapacity} Riders</span><span>{ride.distance} mi away</span></div></div><button onClick={() => onRequestCode(ride.id)} disabled={buttonState.disabled} className={`px-3 py-2 text-xs font-bold rounded-lg transition ${buttonState.className || 'bg-blue-500 hover:bg-blue-600'} disabled:opacity-70 disabled:cursor-not-allowed`}>{buttonState.text}</button></div>);})}</div>)}
        </div>
    );
};

const ProfileScreen: React.FC<{ profile: UserProfile, onUpdate: (u: Partial<UserProfile>) => void }> = ({ profile, onUpdate }) => {
    const [isEmergencyOpen, setIsEmergencyOpen] = useState(false);

    return (
        <div className="p-6 animate-fade-in">
            <div className="text-center">
                <div className="text-6xl mx-auto w-24 h-24 bg-gray-800 rounded-full flex items-center justify-center mb-4">{profile.icon}</div>
                <h1 className="text-3xl font-bold">{profile.name}</h1>
                <p className="text-gray-400">{profile.skillLevel} {profile.bikeType} Rider</p>
            </div>

            <div className="my-6 bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
                <button 
                    onClick={() => setIsEmergencyOpen(!isEmergencyOpen)}
                    className="w-full p-4 flex items-center justify-between text-left hover:bg-gray-750 transition"
                >
                    <h2 className="text-xl font-bold flex items-center gap-2 text-red-400">
                        <FirstAidIcon className="w-5 h-5" /> Emergency Info
                    </h2>
                    {isEmergencyOpen ? <ChevronUpIcon className="w-5 h-5 text-gray-400"/> : <ChevronDownIcon className="w-5 h-5 text-gray-400"/>}
                </button>
                
                {isEmergencyOpen && (
                    <div className="p-4 border-t border-gray-700 space-y-4 animate-fade-in">
                        <p className="text-xs text-gray-500 mb-2">This information is shared with the host and medic if you signal a medical emergency.</p>
                        <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Emergency Contact</label>
                            <input 
                                type="text" 
                                value={profile.emergencyContact} 
                                onChange={e => onUpdate({ emergencyContact: e.target.value })} 
                                className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-sm focus:ring-1 focus:ring-green-500 outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Medical Conditions / Allergies</label>
                            <input 
                                type="text" 
                                value={profile.medicalConditions || ''} 
                                onChange={e => onUpdate({ medicalConditions: e.target.value })} 
                                placeholder="e.g. Asthma, Diabetic, Penicillin Allergy"
                                className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-sm focus:ring-1 focus:ring-green-500 outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Other Important Info</label>
                            <input 
                                type="text" 
                                value={profile.otherInfo || ''} 
                                onChange={e => onUpdate({ otherInfo: e.target.value })} 
                                placeholder="e.g. Blood Type, EpiPen location"
                                className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-sm focus:ring-1 focus:ring-green-500 outline-none"
                            />
                        </div>
                    </div>
                )}
            </div>

            <div className="my-8 bg-gray-800 p-4 rounded-lg">
                <h2 className="text-xl font-bold mb-4">Stats & Achievements</h2>
                <div className="grid grid-cols-2 gap-4">
                    <div className="bg-gray-700 p-3 rounded-lg text-center"><p className="text-2xl font-bold">128</p><p className="text-sm text-gray-400">Total Rides</p></div>
                    <div className="bg-gray-700 p-3 rounded-lg text-center"><p className="text-2xl font-bold">1,502 mi</p><p className="text-sm text-gray-400">Total Distance</p></div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                    <span className="bg-green-500/20 text-green-300 text-xs font-semibold px-2.5 py-1 rounded-full">100 Miles Completed</span>
                    <span className="bg-yellow-500/20 text-yellow-300 text-xs font-semibold px-2.5 py-1 rounded-full">Ride Host Pro</span>
                    <span className="bg-blue-500/20 text-blue-300 text-xs font-semibold px-2.5 py-1 rounded-full">Zero Drop Rider</span>
                </div>
            </div>
            <div className="pb-16">
                <h2 className="text-xl font-bold mb-4">Ride History</h2>
                {profile.rideHistory?.length > 0 ? (<div className="space-y-4">{profile.rideHistory.map(ride => (<div key={ride.id} className="bg-gray-800 p-4 rounded-lg flex gap-4 items-center border border-gray-700"><div className="w-16 h-16 bg-gray-700 rounded-md flex-shrink-0 flex items-center justify-center"><MapPinIcon className="w-8 h-8 text-green-500" /></div><div className="overflow-hidden"><p className="font-bold text-green-400">{ride.date}</p><div className="flex gap-4 text-sm text-gray-400"><span>{ride.distance}</span><span>{ride.duration}</span></div>{ride.notes && <p className="text-sm text-gray-300 mt-1 italic truncate">"{ride.notes}"</p>}</div></div>))}</div>) : (<div className="text-center text-gray-500 bg-gray-800 p-6 rounded-lg"><p>No saved rides yet.</p><p className="text-sm mt-1">Complete a ride and save it to see it here!</p></div>)}
            </div>
        </div>
    );
}

const EndRideScreen: React.FC<{ onDiscard: () => void, onSave: (summary: Omit<RideSummary, 'id'|'date'>) => void, onFinish: () => void }> = ({ onDiscard, onSave, onFinish }) => {
    const [isSaved, setIsSaved] = useState(false);
    const [notes, setNotes] = useState('');
    const handleSave = () => { onSave({ distance: '15.2 mi', duration: '45:32', notes, accolades: ['Speed Demon', 'Long Haul'], }); setIsSaved(true); };
    if (isSaved) {
        return (
            <div className="p-6 text-center animate-fade-in flex flex-col h-full justify-center">
                <CheckIcon className="w-16 h-16 text-green-400 mx-auto mb-4" />
                <h1 className="text-3xl font-bold text-green-400 mb-2">Ride Saved!</h1>
                <p className="text-gray-400 mb-8">Share your adventure with friends.</p>
                <div className="grid grid-cols-5 gap-2 mb-8"><button className="flex flex-col items-center justify-center p-2 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition text-blue-600"><FacebookIcon /><span className="text-xs text-gray-400">Facebook</span></button><button className="flex flex-col items-center justify-center p-2 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition text-pink-500"><InstagramIcon /><span className="text-xs text-gray-400">Instagram</span></button><button className="flex flex-col items-center justify-center p-2 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition text-white"><TikTokIcon /><span className="text-xs text-gray-400">TikTok</span></button><button className="flex flex-col items-center justify-center p-2 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition text-green-500"><MessageIcon /><span className="text-xs text-gray-400">Message</span></button><button className="flex flex-col items-center justify-center p-2 bg-gray-800 rounded-lg space-y-2 hover:bg-gray-700 transition text-gray-400"><MailIcon className="w-8 h-8"/><span className="text-xs text-gray-400">Email</span></button></div>
                <button onClick={onFinish} className="w-full bg-gray-700 hover:bg-gray-600 text-white font-bold py-3 px-4 rounded-lg transition">Done</button>
            </div>
        );
    }
    return (
        <div className="p-4 animate-fade-in space-y-6 pb-6">
            <h1 className="text-3xl font-bold text-green-400">Ride Summary</h1>
            <div className="grid grid-cols-2 gap-4 text-center"><div className="bg-gray-800 p-4 rounded-lg"><p className="text-sm text-gray-400">Distance</p><p className="text-2xl font-bold">15.2 mi</p></div><div className="bg-gray-800 p-4 rounded-lg"><p className="text-sm text-gray-400">Avg Speed</p><p className="text-2xl font-bold">18.4 mph</p></div><div className="bg-gray-800 p-4 rounded-lg"><p className="text-sm text-gray-400">Max Speed</p><p className="text-2xl font-bold">32.1 mph</p></div><div className="bg-gray-800 p-4 rounded-lg"><p className="text-sm text-gray-400">Duration</p><p className="text-2xl font-bold">45:32</p></div></div>
            <div><h2 className="text-xl font-bold text-gray-300 mb-2">Accolades Earned</h2><div className="flex gap-2 flex-wrap"><span className="flex items-center gap-2 bg-yellow-500/20 text-yellow-300 text-sm font-semibold px-3 py-1.5 rounded-full"><SpeedIcon className="w-5 h-5" /> Speed Demon</span><span className="flex items-center gap-2 bg-green-500/20 text-green-300 text-sm font-semibold px-3 py-1.5 rounded-full"><MedalIcon className="w-5 h-5" /> Long Haul</span></div></div>
            <div><label htmlFor="ride-notes" className="block text-sm font-medium text-gray-400 mb-1">How was your ride?</label><textarea id="ride-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={3} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none" placeholder="e.g. Great ride, perfect weather!"></textarea></div>
            <div><h2 className="text-xl font-bold text-gray-300 mb-2">Photos</h2><button className="w-full border-2 border-dashed border-gray-600 rounded-lg p-6 flex flex-col items-center justify-center text-gray-400 hover:bg-gray-800 hover:border-gray-500 transition"><CameraIcon className="w-8 h-8 mb-2" /><span>Add Photos</span></button></div>
            <div className="flex gap-4 pt-2"><button onClick={onDiscard} className="w-1/2 bg-gray-700 hover:bg-gray-600 text-white font-bold py-3 px-4 rounded-lg transition">Discard</button><button onClick={handleSave} className="w-1/2 bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-4 rounded-lg transition">Save Ride</button></div>
        </div>
    );
};

const HostScreen: React.FC<{
    rideCode: string;
    spectatorCode: string;
    riders: Rider[];
    onStartRide: () => void;
    joinRequests: { id: string; name: string; icon: string }[];
    onAccept: (req: { id: string; name: string; icon: string }) => void;
    onDeny: (id: string) => void;
    codeRequests: { userId: string; userName: string; userIcon: string; rideId: string }[];
    onSendCode: (userId: string) => void;
    onDenyCodeRequest: (userId: string) => void;
    rideDetails: RideDetails | null;
}> = ({ rideCode, spectatorCode, riders, onStartRide, joinRequests, onAccept, onDeny, codeRequests, onSendCode, onDenyCodeRequest, rideDetails }) => {
    const [copied, setCopied] = useState(false);
    const copyCode = () => {
        navigator.clipboard.writeText(rideCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="p-6 animate-fade-in flex flex-col h-full">
            <h1 className="text-3xl font-bold text-green-400 mb-2">Lobby</h1>
            <div className="bg-gray-800 p-6 rounded-xl text-center mb-2 border border-gray-700 shadow-lg relative overflow-hidden">
                <p className="text-gray-400 uppercase text-xs font-bold tracking-widest mb-2">Ride Code</p>
                <div className="text-5xl font-mono font-bold text-white tracking-widest mb-4 relative z-10">{rideCode}</div>
                <button onClick={copyCode} className="text-sm text-green-400 hover:text-green-300 font-bold relative z-10">
                    {copied ? "Copied!" : "Tap to Copy"}
                </button>
                <div className="absolute -right-4 -bottom-4 text-gray-700/20 transform rotate-12">
                    <LogoIcon />
                </div>
            </div>
             
             <div className="bg-gray-800/50 p-3 rounded-lg text-center mb-6 border border-gray-700 flex justify-between items-center px-6">
                <span className="text-gray-400 uppercase text-xs font-bold tracking-widest">Spectator Code</span>
                <span className="font-mono font-bold text-blue-300 tracking-widest">{spectatorCode}</span>
            </div>

            {codeRequests.length > 0 && (
                <div className="mb-6 animate-pulse">
                     <h3 className="text-sm font-bold text-yellow-400 uppercase mb-2 px-1">Access Requests</h3>
                     <div className="space-y-2">
                        {codeRequests.map(req => (
                            <div key={req.userId} className="bg-yellow-500/10 border border-yellow-500/30 p-3 rounded-lg flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <span className="text-2xl">{req.userIcon}</span>
                                    <span className="font-bold text-sm">{req.userName}</span>
                                </div>
                                <div className="flex gap-2">
                                    <button onClick={() => onDenyCodeRequest(req.userId)} className="p-2 bg-gray-700 rounded text-red-400 hover:bg-gray-600"><XIcon className="w-4 h-4"/></button>
                                    <button onClick={() => onSendCode(req.userId)} className="p-2 bg-green-600 rounded text-white hover:bg-green-500"><CheckIcon className="w-4 h-4"/></button>
                                </div>
                            </div>
                        ))}
                     </div>
                </div>
            )}

            <div className="flex-grow overflow-y-auto">
                 <h3 className="text-sm font-bold text-gray-500 uppercase mb-3 px-1 flex justify-between">
                     <span>Riders ({riders.length})</span>
                     {rideDetails?.subGroups?.length && <span className="text-xs normal-case font-normal">Groups: {rideDetails.subGroups.length}</span>}
                 </h3>
                 <div className="space-y-2">
                    {riders.map(rider => (
                        <div key={rider.id} className={`p-3 rounded-lg flex items-center justify-between border ${rider.isHost ? 'bg-green-900/20 border-green-500/50' : 'bg-gray-800 border-gray-700'}`}>
                            <div className="flex items-center gap-3">
                                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-xl bg-gray-700 relative`}>
                                    {rider.icon}
                                    {rider.groupId && rider.groupId !== 'main' && (
                                        <div className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-gray-800 ${rider.color}`}></div>
                                    )}
                                </div>
                                <div>
                                    <p className="font-bold text-sm text-white">{rider.name} {rider.isHost && <span className="text-xs text-green-400 ml-1">(Host)</span>}</p>
                                    <p className="text-xs text-gray-500">{rider.bikeType || 'Rider'}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                {rider.role && rider.role !== 'Rider' && <span className="text-[10px] uppercase font-bold bg-blue-900 text-blue-300 px-2 py-0.5 rounded">{rider.role}</span>}
                            </div>
                        </div>
                    ))}
                 </div>
            </div>
            
            <div className="pt-4 mt-4 border-t border-gray-700">
                <button onClick={onStartRide} className="w-full bg-green-500 hover:bg-green-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-green-500/20 transition transform hover:scale-[1.02]">
                    Start Ride
                </button>
            </div>
        </div>
    );
};

const JoiningScreen: React.FC<{
    onJoinSuccess: (mode: 'rider' | 'spectator') => void;
    onBack: () => void;
    initialCode: string | null;
    clearInitialCode: () => void;
}> = ({ onJoinSuccess, onBack, initialCode, clearInitialCode }) => {
    const [code, setCode] = useState(initialCode || '');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (initialCode) setCode(initialCode);
    }, [initialCode]);

    const handleJoin = (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        
        // Simulate network request and validation
        setTimeout(() => {
            if (code.startsWith('LOOK-') || (code.length > 6 && code.includes('-'))) { // Simple check for spectator format
                 clearInitialCode();
                 onJoinSuccess('spectator');
            } else if (code.length === 6 && !isNaN(Number(code))) {
                clearInitialCode();
                onJoinSuccess('rider');
            } else {
                setError('Invalid code. Enter a 6-digit Rider code or Spectator code.');
                setLoading(false);
            }
        }, 1500);
    };

    return (
        <div className="p-6 animate-fade-in flex flex-col h-full">
             <button onClick={onBack} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6">
                <BackIcon /> Back
            </button>
            <div className="flex-grow flex flex-col justify-center">
                <h1 className="text-3xl font-bold text-white mb-2">Join a Ride</h1>
                <p className="text-gray-400 mb-8">Enter the code provided by the host.</p>
                
                <form onSubmit={handleJoin} className="space-y-6">
                    <div className="relative">
                        <input 
                            type="text" 
                            value={code} 
                            onChange={e => setCode(e.target.value.toUpperCase())}
                            className="w-full bg-gray-800 border-2 border-gray-700 rounded-xl p-6 text-center text-3xl font-mono tracking-[0.1em] text-white focus:border-green-500 focus:ring-0 outline-none transition-colors uppercase placeholder-gray-600"
                            placeholder="CODE"
                        />
                    </div>
                    
                    {error && <p className="text-red-400 text-center text-sm">{error}</p>}

                    <button 
                        type="submit" 
                        disabled={code.length < 6 || loading}
                        className="w-full bg-green-500 hover:bg-green-600 disabled:bg-gray-700 disabled:text-gray-500 text-white font-bold py-4 rounded-xl shadow-lg shadow-green-500/20 transition transform hover:scale-[1.02] flex justify-center items-center gap-2"
                    >
                        {loading ? <SpinnerIcon /> : 'Enter Ride'}
                    </button>
                </form>
            </div>
        </div>
    );
};

const RideScreen: React.FC<{
    riders: Rider[];
    setRiders: React.Dispatch<React.SetStateAction<Rider[]>>;
    radius: number;
    setRadius: (r: number) => void;
    isHost: boolean;
    isSpectating: boolean;
    userLocation: { lat: number, lng: number } | null;
    onDistressSignal: (riderId: string, type?: string, details?: string) => void;
    onCancelDistress: (riderId: string) => void;
    rideCode: string;
    spectatorCode: string;
}> = ({ riders, setRiders, radius, setRadius, isHost, isSpectating, userLocation, onDistressSignal, onCancelDistress, rideCode, spectatorCode }) => {
    const [viewMode, setViewMode] = useState<'radar' | 'list'>('radar');
    const [isRollCallOpen, setIsRollCallOpen] = useState(false);
    const [showCodes, setShowCodes] = useState(false);
    const selfRider = riders.find(r => r.id === 'user');
    
    const currentUser = riders.find(r => r.id === 'user');
    const hasRollCallAccess = (isHost || currentUser?.role === 'SubHost') && !isSpectating;
    
    const missingRiders = riders.filter(r => r.status !== RiderStatus.Synced);
    const presentCount = riders.length - missingRiders.length;

    // Simulate movement for demo
    useEffect(() => {
        const interval = setInterval(() => {
            setRiders(current => current.map(r => {
                if (r.id === 'user') return r;
                // Random small movement
                const moveLat = (Math.random() - 0.5) * 0.0002;
                const moveLng = (Math.random() - 0.5) * 0.0002;
                // Update distance logic would go here
                return {
                    ...r,
                    position: { lat: r.position.lat + moveLat, lng: r.position.lng + moveLng },
                    distance: r.distance // simplify for mock
                };
            }));
        }, 2000);
        return () => clearInterval(interval);
    }, [setRiders]);

    const calculatePositionOnRadar = (rider: Rider) => {
        if (!userLocation) return { x: 50, y: 50 };
        const latDiff = rider.position.lat - userLocation.lat;
        const lngDiff = rider.position.lng - userLocation.lng;
        // Scale factor (approximate)
        const scale = 10000; // Adjust based on "radius"
        const x = 50 + (lngDiff * scale);
        const y = 50 - (latDiff * scale);
        
        // Clamp to circle
        const dist = Math.sqrt(Math.pow(x - 50, 2) + Math.pow(y - 50, 2));
        if (dist > 45) {
             const angle = Math.atan2(y - 50, x - 50);
             return {
                 x: 50 + Math.cos(angle) * 45,
                 y: 50 + Math.sin(angle) * 45,
                 clamped: true
             };
        }
        return { x, y, clamped: false };
    };

    return (
        <div className="flex flex-col h-full animate-fade-in relative">
            {isSpectating && (
                <div className="bg-blue-600/90 text-white text-xs font-bold text-center py-1 absolute top-0 left-0 right-0 z-40">
                    SPECTATOR VIEW
                </div>
            )}

             <div className="absolute top-4 right-4 z-10 bg-gray-900/80 backdrop-blur p-1 rounded-lg flex border border-gray-700">
                <button onClick={() => setShowCodes(!showCodes)} className="p-2 rounded text-gray-400 hover:text-white border-r border-gray-700 mr-1"><InfoIcon className="w-5 h-5"/></button>
                <button onClick={() => setViewMode('radar')} className={`p-2 rounded ${viewMode === 'radar' ? 'bg-green-500 text-white' : 'text-gray-400'}`}><CrosshairIcon className="w-5 h-5"/></button>
                <button onClick={() => setViewMode('list')} className={`p-2 rounded ${viewMode === 'list' ? 'bg-green-500 text-white' : 'text-gray-400'}`}><GroupRideIcon className="w-5 h-5"/></button>
            </div>

            {showCodes && (
                <div className="absolute top-16 right-4 z-50 bg-gray-900 border border-gray-600 p-4 rounded-xl shadow-2xl w-64 animate-fade-in">
                    <div className="space-y-4">
                        <div>
                            <p className="text-xs text-gray-400 uppercase font-bold">Ride Code</p>
                            <p className="text-2xl font-mono text-white font-bold tracking-wider">{rideCode}</p>
                        </div>
                        <div>
                            <p className="text-xs text-gray-400 uppercase font-bold">Spectator Code</p>
                            <p className="text-xl font-mono text-blue-300 font-bold tracking-wider">{spectatorCode}</p>
                        </div>
                    </div>
                </div>
            )}

            {hasRollCallAccess && (
                <div className="absolute top-4 left-4 z-30">
                    {isRollCallOpen ? (
                         <div className="bg-gray-900/95 backdrop-blur border border-gray-600 rounded-xl overflow-hidden shadow-2xl w-64 animate-fade-in">
                            <div className="bg-gray-800/50 p-3 flex justify-between items-center border-b border-gray-700">
                                <h3 className="font-bold text-white flex items-center gap-2 text-sm">
                                    <ClipboardListIcon className="w-4 h-4 text-green-400"/> Roll Call
                                </h3>
                                <button onClick={() => setIsRollCallOpen(false)} className="p-1 hover:bg-gray-700 rounded text-gray-400 hover:text-white">
                                    <MinusIcon className="w-5 h-5" />
                                </button>
                            </div>
                             <div className="p-3 space-y-3">
                                <div className="flex gap-2">
                                    <div className="flex-1 bg-green-900/20 border border-green-500/30 p-2 rounded text-center">
                                        <div className="text-lg font-bold text-green-400">{presentCount}</div>
                                        <div className="text-[10px] text-green-300 uppercase">Present</div>
                                    </div>
                                    <div className="flex-1 bg-red-900/20 border border-red-500/30 p-2 rounded text-center">
                                        <div className="text-lg font-bold text-red-400">{missingRiders.length}</div>
                                        <div className="text-[10px] text-red-300 uppercase">Missing</div>
                                    </div>
                                </div>
                                
                                {missingRiders.length > 0 ? (
                                    <div className="max-h-40 overflow-y-auto space-y-1">
                                        <p className="text-[10px] font-bold text-gray-500 uppercase">Attention Needed</p>
                                        {missingRiders.map(r => (
                                            <div key={r.id} className="flex justify-between items-center bg-gray-800/50 p-2 rounded border border-gray-700">
                                                <span className="text-xs font-bold text-gray-200">{r.name}</span>
                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${r.status === RiderStatus.Distress ? 'bg-red-500 text-white' : 'bg-yellow-500/20 text-yellow-500'}`}>
                                                    {r.status === RiderStatus.Distress ? 'SOS' : 'AWAY'}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="bg-green-500/10 border border-green-500/20 rounded p-2 flex items-center justify-center gap-2 text-green-400 text-xs font-bold">
                                        <CheckIcon className="w-4 h-4" /> All Riders Accounted For
                                    </div>
                                )}
                             </div>
                         </div>
                    ) : (
                        <button onClick={() => setIsRollCallOpen(true)} className="bg-gray-800/90 backdrop-blur border border-gray-600 hover:border-gray-500 text-white p-2 pr-4 rounded-lg shadow-lg flex items-center gap-2 transition group">
                            <div className="bg-gray-700 p-1.5 rounded group-hover:bg-gray-600 transition">
                                <ClipboardListIcon className="w-5 h-5 text-green-400"/>
                            </div>
                            <span className="text-xs font-bold uppercase tracking-wider">Roll Call</span>
                            {missingRiders.length > 0 && (
                                <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 rounded-full absolute -top-1 -right-1 animate-bounce">{missingRiders.length}</span>
                            )}
                        </button>
                    )}
                </div>
            )}

            {viewMode === 'radar' ? (
                <div className="flex-grow relative bg-gray-900 overflow-hidden flex items-center justify-center">
                    {/* Radar Grid */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none">
                        <div className="w-[200px] h-[200px] border border-green-500 rounded-full absolute"></div>
                        <div className="w-[350px] h-[350px] border border-green-500 rounded-full absolute"></div>
                        <div className="w-[500px] h-[500px] border border-green-500 rounded-full absolute"></div>
                        <div className="w-full h-px bg-green-500 absolute"></div>
                        <div className="h-full w-px bg-green-500 absolute"></div>
                    </div>
                    
                    {/* Radar Scanner Animation */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                         <div className="w-[500px] h-[500px] bg-gradient-to-r from-transparent via-green-500/10 to-transparent rounded-full animate-spin-slow opacity-30 origin-center" style={{clipPath: 'polygon(50% 50%, 100% 0, 100% 50%)'}}></div>
                    </div>

                    {/* Riders on Radar */}
                    <div className="relative w-[300px] h-[300px]">
                        {/* Self */}
                        {!isSpectating && (
                            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-20">
                                <div className="w-4 h-4 bg-blue-500 rounded-full border-2 border-white shadow-[0_0_15px_rgba(59,130,246,0.8)]"></div>
                            </div>
                        )}

                        {riders.filter(r => r.id !== 'user').map(rider => {
                            const pos = calculatePositionOnRadar(rider);
                            const isDistress = rider.status === RiderStatus.Distress;
                            return (
                                <div 
                                    key={rider.id}
                                    className={`absolute transform -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-linear flex flex-col items-center cursor-pointer group z-10`}
                                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                                >
                                    <div className={`relative ${isDistress ? 'animate-ping' : ''}`}>
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs shadow-lg border-2 ${isDistress ? 'bg-red-600 border-red-300' : `${rider.color} border-white`}`}>
                                            {rider.icon}
                                        </div>
                                        {rider.role && rider.role !== 'Rider' && <div className="absolute -top-2 -right-2 bg-gray-900 text-[8px] px-1 rounded border border-gray-600 text-white">{rider.role[0]}</div>}
                                    </div>
                                    <div className="absolute top-8 opacity-0 group-hover:opacity-100 bg-gray-900 text-white text-xs px-2 py-1 rounded whitespace-nowrap pointer-events-none z-30 border border-gray-600">
                                        {rider.name}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    
                    {/* Radar Controls */}
                    <div className="absolute bottom-20 left-0 right-0 flex justify-center gap-4">
                        <button onClick={() => setRadius(Math.max(50, radius - 50))} className="bg-gray-800/80 p-3 rounded-full text-white border border-gray-600"><MinusIcon /></button>
                        <div className="bg-gray-800/80 px-4 py-3 rounded-full text-white font-mono text-sm border border-gray-600 flex items-center gap-2">
                            <span className="text-green-400 font-bold">{radius} ft</span> Radius
                        </div>
                        <button onClick={() => setRadius(radius + 50)} className="bg-gray-800/80 p-3 rounded-full text-white border border-gray-600"><PlusIcon /></button>
                    </div>
                </div>
            ) : (
                <div className="flex-grow p-4 overflow-y-auto pb-20">
                     <h2 className="text-xl font-bold mb-4">Rider Status</h2>
                     <div className="space-y-3">
                        {riders.map(rider => (
                            <div key={rider.id} className={`bg-gray-800 p-4 rounded-xl border ${rider.status === RiderStatus.Distress ? 'border-red-500 animate-pulse' : 'border-gray-700'} flex items-center justify-between`}>
                                <div className="flex items-center gap-3">
                                    <div className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl ${rider.color} text-white`}>
                                        {rider.icon}
                                    </div>
                                    <div>
                                        <p className="font-bold text-white flex items-center gap-2">
                                            {rider.name}
                                            {rider.role && rider.role !== 'Rider' && <span className="text-[10px] bg-gray-700 px-2 py-0.5 rounded uppercase text-gray-300">{rider.role}</span>}
                                        </p>
                                        <p className={`text-xs ${rider.status === RiderStatus.Distress ? 'text-red-400 font-bold' : 'text-gray-400'}`}>
                                            {rider.status === RiderStatus.Distress ? 'DISTRESS SIGNAL' : (rider.id === 'user' ? 'You' : `${Math.floor(Math.random() * 50)} ft away`)}
                                        </p>
                                    </div>
                                </div>
                                <div>
                                    {rider.status === RiderStatus.Distress ? (
                                        <div className="flex gap-2">
                                             <button className="p-2 bg-red-500 rounded-full text-white animate-bounce"><MapPinIcon className="w-5 h-5"/></button>
                                             <button className="p-2 bg-green-500 rounded-full text-white"><MessageIcon className="w-5 h-5"/></button>
                                        </div>
                                    ) : (
                                        <div className={`w-3 h-3 rounded-full ${rider.status === RiderStatus.Synced ? 'bg-green-500' : 'bg-yellow-500'}`}></div>
                                    )}
                                </div>
                            </div>
                        ))}
                     </div>
                </div>
            )}
        </div>
    );
};

const BottomNav: React.FC<{ activeScreen: Screen, onNavigate: (s: Screen) => void }> = ({ activeScreen, onNavigate }) => {
  const navItems = [
    { screen: 'home', icon: <LogoIcon />, label: 'Home' },
    { screen: 'in_ride', icon: <HistoryIcon />, label: 'Ride' },
    { screen: 'scan', icon: <ScanIcon />, label: 'Scan' },
    { screen: 'profile', icon: <UserIcon />, label: 'Profile' },
    { screen: 'emergency', icon: <SOSIcon />, label: 'SOS' },
  ];
  return (
    <div className="w-full max-w-md mx-auto bg-gray-800/50 backdrop-blur-lg border-t border-gray-700">
      <div className="flex justify-around items-center h-16">
        {navItems.map(item => (
          <button key={item.screen} onClick={() => onNavigate(item.screen as Screen)} className={`flex flex-col items-center justify-center w-full h-full transition-colors duration-200 ${activeScreen === item.screen ? 'text-green-400' : (item.screen === 'emergency' ? 'text-red-500 hover:text-red-400' : 'text-gray-400 hover:text-white')}`}>
            {React.cloneElement(item.icon, { className: 'w-7 h-7 mb-1' })}
            <span className="text-xs font-medium">{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default App;
