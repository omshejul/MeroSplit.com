import React from 'react';
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { type EmailTarget, type EmailLinkInspection } from '../emailLink';
import { APP_ORIGIN } from '../appLinks';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web' ? window.location.origin : APP_ORIGIN);
export const uuid = () => Crypto.randomUUID();
export type Transfer = { sender: string; recipient: string; amount: string };
export type EmailEntry = { id: string | null; phase: 'opening' | 'switch' | 'target' | 'name' | 'error'; error: string; sent: boolean; target?: EmailTarget;
  inspection?: EmailLinkInspection; switchFromUserId?: number };
