import { Timestamp } from 'firebase/firestore';

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  role?: 'admin' | 'user';
}

export type BookStatus = 'issued' | 'returned';

export interface Book {
  id: string;
  userId: string;
  title: string;
  author: string;
  issueDate: Timestamp;
  renewalCount: number;
  status: BookStatus;
  nextActionDate: Timestamp;
  finalReturnDate: Timestamp;
  lastRenewalDate?: Timestamp;
}

export interface Notification {
  id: string;
  userId: string;
  bookId: string;
  type: 'renewal' | 'return_approaching' | 'return_due';
  date: Timestamp;
  sent: boolean;
}
