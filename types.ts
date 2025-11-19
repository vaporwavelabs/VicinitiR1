
export enum SkillLevel {
  Beginner = 'Beginner',
  Intermediate = 'Intermediate',
  Advanced = 'Advanced',
  Pro = 'Pro',
}

export interface RideSummary {
  id: string;
  date: string;
  distance: string;
  duration: string;
  notes: string;
  accolades: string[];
}

export interface UserProfile {
  name: string;
  icon: string;
  bikeType: string;
  emergencyContact: string;
  medicalConditions?: string;
  otherInfo?: string;
  skillLevel: SkillLevel;
  rideHistory: RideSummary[];
}

export enum RiderStatus {
  Synced,
  MildWarning,
  AtRisk,
  Critical,
  Lost,
  Missing,
  Distress,
}

export type RiderRole = 'Host' | 'Medic' | 'Mechanic' | 'Sweep' | 'Rider' | 'SubHost' | 'Spectator';

export interface Rider {
  id:string;
  name: string;
  icon: string;
  isHost: boolean;
  role?: RiderRole;
  groupId?: string; // 'main' or sub-group ID
  color?: string; // tailwind color class for marker background
  position: { lat: number; lng: number };
  status: RiderStatus;
  distance: number;
  emergencyContact: string;
  skillLevel: SkillLevel;
}

export interface AreaScanResult {
  title: string;
  description: string;
  sources: { title: string; uri: string }[];
}

export interface PublicRide {
  id: string;
  hostName: string;
  hostIcon: string;
  riderCount: number;
  riderCapacity: number;
  skillLevel: SkillLevel;
  distance: number; // in miles
}

export interface SubGroup {
  id: string;
  name: string;
  color: string; // tailwind class identifier, e.g. 'blue'
  code: string;
  capacity: number;
}

export interface RideDetails {
  name: string;
  description: string;
  destination?: string;
  startLocation?: string;
  date?: string;
  time?: string;
  code: string; // Main group code
  spectatorCode?: string; // Code for spectators
  subGroups: SubGroup[];
  isScheduled: boolean;
}