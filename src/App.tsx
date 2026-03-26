/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  Timestamp, 
  orderBy,
  setDoc,
  getDoc
} from 'firebase/firestore';
import { 
  Book as BookIcon, 
  Scroll, 
  Feather, 
  LogOut, 
  Plus, 
  Clock, 
  CheckCircle, 
  AlertCircle,
  Mail,
  Calendar,
  User as UserIcon
} from 'lucide-react';
import { format, addDays, differenceInDays, isBefore, isAfter } from 'date-fns';
import { Toaster, toast } from 'react-hot-toast';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { Book, UserProfile, BookStatus } from './types';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const LIBRARY_EMAIL = 'chakraborty.supraana@gmail.com';

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [newBook, setNewBook] = useState({ title: '', author: '' });
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  const requestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') return;
    
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      
      if (permission === 'granted') {
        toast.success('The Scribe now has permission to send you scrolls!');
        new Notification("The Scribe's Ledger", {
          body: "Notifications enabled. You will receive alerts for your books.",
        });
      } else if (permission === 'denied') {
        toast.error('Notifications were denied. You will only see alerts within the ledger.');
      }
    } catch (error) {
      console.error('Failed to request notification permission', error);
    }
  };

  const sendPushNotification = (title: string, body: string, id: string, bookId?: string) => {
    if (notificationPermission === 'granted') {
      // Simple check to avoid duplicate notifications in the same session
      // In a real app, we'd use a more robust way to track sent notifications
      const notification = new Notification(title, { body, tag: id });
      
      notification.onclick = () => {
        window.focus();
        if (bookId) {
          const element = document.getElementById(`book-${bookId}`);
          if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
            // Add a temporary highlight effect
            element.classList.add('ring-4', 'ring-gold', 'ring-offset-4', 'ring-offset-ink', 'scale-[1.02]');
            setTimeout(() => {
              element.classList.remove('ring-4', 'ring-gold', 'ring-offset-4', 'ring-offset-ink', 'scale-[1.02]');
            }, 3000);
          }
        }
      };
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        // Sync user profile
        const userRef = doc(db, 'users', firebaseUser.uid);
        const userDoc = await getDoc(userRef);
        
        const profileData: UserProfile = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || '',
          photoURL: firebaseUser.photoURL || '',
        };

        if (!userDoc.exists()) {
          await setDoc(userRef, profileData);
        }
        setProfile(profileData);
      } else {
        setProfile(null);
        setBooks([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'books'),
      where('userId', '==', user.uid),
      orderBy('issueDate', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const booksData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Book[];
      setBooks(booksData);
      checkNotifications(booksData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'books');
    });

    return () => unsubscribe();
  }, [user]);

  const checkNotifications = (currentBooks: Book[]) => {
    currentBooks.forEach(book => {
      if (book.status === 'returned') return;

      const now = new Date();
      const nextAction = book.nextActionDate.toDate();
      const daysUntilAction = differenceInDays(nextAction, now);

      // Return approaching notifications (2 days before and 1 day before)
      if (book.renewalCount === 3) {
        if (daysUntilAction === 2) {
          const title = "Scroll Alert";
          const body = `Your book "${book.title}" must be returned in 2 days!`;
          toast(`${title}: ${body}`, {
            icon: '📜',
            id: `return-2-${book.id}`,
            duration: 5000,
          });
          sendPushNotification(title, body, `return-2-${book.id}`, book.id);
        } else if (daysUntilAction === 1) {
          const title = "Urgent Scroll";
          const body = `Your book "${book.title}" must be returned tomorrow!`;
          toast(`${title}: ${body}`, {
            icon: '🖋️',
            id: `return-1-${book.id}`,
            duration: 5000,
          });
          sendPushNotification(title, body, `return-1-${book.id}`, book.id);
        }
      }

      // Renewal due notification
      if (isBefore(nextAction, now) && book.renewalCount < 3) {
        const title = "The Scribe awaits";
        const body = `Renewal for "${book.title}" is due!`;
        toast(`${title}: ${body}`, {
          icon: '🪶',
          id: `renewal-due-${book.id}`,
          duration: 5000,
        });
        sendPushNotification(title, body, `renewal-due-${book.id}`, book.id);
      }
    });
  };

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      toast.success('Welcome to the Scribe\'s Ledger!');
    } catch (error) {
      console.error('Login failed', error);
      toast.error('The gates remained closed. Try again.');
    }
  };

  const handleLogout = () => {
    signOut(auth);
    toast.success('Safe travels, scholar.');
  };

  const issueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newBook.title || !newBook.author) return;

    const now = new Date();
    const nextActionDate = addDays(now, 14); // 1st renewal after 2 weeks
    const finalReturnDate = addDays(now, 35); // Total 5 weeks

    try {
      await addDoc(collection(db, 'books'), {
        userId: user.uid,
        title: newBook.title,
        author: newBook.author,
        issueDate: Timestamp.fromDate(now),
        renewalCount: 0,
        status: 'issued',
        nextActionDate: Timestamp.fromDate(nextActionDate),
        finalReturnDate: Timestamp.fromDate(finalReturnDate),
      });
      setNewBook({ title: '', author: '' });
      setShowIssueForm(false);
      toast.success('The book has been recorded in the ledger.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'books');
    }
  };

  const renewBook = async (book: Book) => {
    if (book.renewalCount >= 3) {
      toast.error('No more renewals permitted by the High Librarian.');
      return;
    }

    const nextRenewalCount = book.renewalCount + 1;
    const currentNextAction = book.nextActionDate.toDate();
    const newNextAction = addDays(currentNextAction, 7); // Every subsequent renewal is 1 week

    try {
      await updateDoc(doc(db, 'books', book.id), {
        renewalCount: nextRenewalCount,
        nextActionDate: Timestamp.fromDate(newNextAction),
        lastRenewalDate: Timestamp.now(),
      });

      // Prepare email draft
      const subject = encodeURIComponent(`Renewal Request: ${book.title}`);
      const body = encodeURIComponent(`Respected Sir/Mam,\n\nKindly reissue book name "${book.title}" and author "${book.author}".\n\nThank you.`);
      const mailtoUrl = `mailto:${LIBRARY_EMAIL}?subject=${subject}&body=${body}`;
      
      // Open mail client
      window.location.href = mailtoUrl;

      toast(`The Scribe has prepared your scroll for the library.`, {
        icon: '🖋️',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `books/${book.id}`);
    }
  };

  const returnBook = async (book: Book) => {
    try {
      await updateDoc(doc(db, 'books', book.id), {
        status: 'returned',
      });
      toast.success('The book has been safely returned to the archives.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `books/${book.id}`);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-wood">
        <div className="text-parchment animate-pulse flex flex-col items-center">
          <Scroll size={64} className="mb-4" />
          <p className="font-serif text-2xl">Unrolling the Ledger...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-4 md:p-8">
      <Toaster position="top-right" />
      
      <header className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center mb-16 gap-8">
        <div className="flex items-center gap-6">
          <div className="relative group">
            <div className="p-4 bg-ink/80 rounded-2xl border border-gold/40 shadow-2xl backdrop-blur-md transition-all duration-500 group-hover:border-gold group-hover:shadow-gold/20">
              <div className="relative">
                <Scroll size={44} className="text-gold opacity-80" />
                <Feather size={28} className="text-gold absolute -top-2 -right-2 transform rotate-12 group-hover:rotate-45 transition-transform duration-500" />
              </div>
            </div>
            <div className="absolute -inset-2 bg-gold/10 blur-xl rounded-full -z-10 group-hover:bg-gold/20 transition-all"></div>
          </div>
          <div>
            <div className="flex flex-col">
              <span className="text-parchment/40 font-serif text-sm uppercase tracking-[0.3em] mb-1">The</span>
              <h1 className="text-5xl md:text-7xl font-serif title-glow leading-none flex flex-col md:flex-row md:items-baseline gap-x-3">
                <span className="text-parchment italic font-light">Scribe's</span>
                <span className="text-gold font-bold">Ledger</span>
              </h1>
            </div>
            <p className="text-parchment/30 text-xs font-serif mt-2 tracking-widest uppercase">Custodian of Knowledge & Time</p>
          </div>
        </div>

        {user ? (
          <div className="flex items-center gap-4 bg-ink/40 p-3 rounded-lg border border-gold/30 backdrop-blur-sm">
            <div className="text-right hidden sm:block">
              <p className="text-parchment font-serif">{user.displayName}</p>
              <p className="text-parchment/50 text-xs">{user.email}</p>
            </div>
            {user.photoURL ? (
              <img src={user.photoURL} alt="Scholar" className="w-10 h-10 rounded-full border border-gold" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-10 h-10 rounded-full border border-gold flex items-center justify-center bg-parchment/10">
                <UserIcon className="text-gold" size={20} />
              </div>
            )}
            <button onClick={handleLogout} className="p-2 text-parchment hover:text-gold transition-colors">
              <LogOut size={20} />
            </button>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-4 items-center">
            {notificationPermission === 'default' && (
              <button 
                onClick={requestNotificationPermission}
                className="text-parchment/60 hover:text-gold text-sm font-serif flex items-center gap-2 transition-colors"
              >
                <AlertCircle size={16} />
                Enable Scroll Alerts
              </button>
            )}
            <button onClick={handleLogin} className="ink-button px-8 py-3 flex items-center gap-2">
              <Feather size={20} />
              Enter the Archives
            </button>
          </div>
        )}
      </header>

      <main className="max-w-6xl mx-auto">
        {!user ? (
          <div className="parchment max-w-2xl mx-auto p-12 text-center">
            <div className="medieval-border flex flex-col items-center">
              <div className="relative mb-8">
                <Scroll size={100} className="text-ink/10" />
                <Feather size={40} className="text-gold absolute bottom-0 right-0 transform -rotate-12" />
              </div>
              <h2 className="text-4xl font-serif mb-6 tracking-tight">Welcome, Scholar</h2>
              <p className="text-xl mb-10 leading-relaxed text-ink/70 font-serif italic">
                "In this digital scriptorium, we track the passage of time for every book you borrow. 
                Keep your records clean, and the Scribe shall ensure no fines befall your name."
              </p>
              <button onClick={handleLogin} className="ink-button px-12 py-4 text-xl">
                Sign in with Google
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column: Stats & Actions */}
            <div className="lg:col-span-1 space-y-8">
              <div className="parchment p-6">
                <h3 className="text-2xl font-serif mb-6 border-b border-ink/20 pb-2 flex items-center gap-2">
                  <Feather size={20} />
                  Scribe's Actions
                </h3>
                
                {notificationPermission === 'default' && (
                  <button 
                    onClick={requestNotificationPermission}
                    className="w-full mb-4 p-3 bg-gold/10 border border-gold/30 rounded-lg text-ink text-sm font-serif flex items-center gap-3 hover:bg-gold/20 transition-all"
                  >
                    <AlertCircle size={20} className="text-gold" />
                    <span>Allow the Scribe to send you push notifications for book reminders.</span>
                  </button>
                )}

                <button 
                  onClick={() => setShowIssueForm(!showIssueForm)}
                  className="w-full ink-button py-3 flex items-center justify-center gap-2 mb-4"
                >
                  <Plus size={20} />
                  Issue New Book
                </button>
                
                {showIssueForm && (
                  <form onSubmit={issueBook} className="mt-6 space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
                    <div>
                      <label className="block text-xs uppercase tracking-widest mb-1 opacity-60">Book Title</label>
                      <input 
                        type="text" 
                        required
                        className="w-full quill-input"
                        placeholder="e.g. The Canterbury Tales"
                        value={newBook.title}
                        onChange={e => setNewBook({...newBook, title: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-widest mb-1 opacity-60">Author</label>
                      <input 
                        type="text" 
                        required
                        className="w-full quill-input"
                        placeholder="e.g. Geoffrey Chaucer"
                        value={newBook.author}
                        onChange={e => setNewBook({...newBook, author: e.target.value})}
                      />
                    </div>
                    <div className="flex gap-2 pt-2">
                      <button type="submit" className="flex-1 ink-button py-2 rounded text-sm">Record</button>
                      <button type="button" onClick={() => setShowIssueForm(false)} className="px-4 py-2 border border-ink/20 rounded text-sm hover:bg-ink/5">Cancel</button>
                    </div>
                  </form>
                )}
              </div>

              <div className="parchment p-6">
                <h3 className="text-2xl font-serif mb-4 border-b border-ink/20 pb-2">Archive Stats</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="text-center p-4 border border-ink/10 rounded">
                    <p className="text-3xl font-serif gold-text">{books.filter(b => b.status === 'issued').length}</p>
                    <p className="text-xs uppercase tracking-tighter opacity-60">Currently Issued</p>
                  </div>
                  <div className="text-center p-4 border border-ink/10 rounded">
                    <p className="text-3xl font-serif gold-text">{books.filter(b => b.status === 'returned').length}</p>
                    <p className="text-xs uppercase tracking-tighter opacity-60">Returned</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Book List */}
            <div className="lg:col-span-2 space-y-6">
              <h2 className="text-3xl font-serif text-parchment flex items-center gap-3">
                <Scroll className="text-gold" />
                Your Current Records
              </h2>

              {books.length === 0 ? (
                <div className="parchment p-12 text-center opacity-80">
                  <p className="italic text-lg">The ledger is empty. No books have been issued to your name.</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {books.map((book) => {
                    const isReturned = book.status === 'returned';
                    const nextAction = book.nextActionDate.toDate();
                    const isOverdue = !isReturned && isBefore(nextAction, new Date());
                    const daysLeft = differenceInDays(nextAction, new Date());
                    
                    return (
                      <div 
                        key={book.id} 
                        id={`book-${book.id}`}
                        className={cn(
                          "parchment p-6 transition-all duration-500",
                          isReturned && "opacity-60 grayscale-[0.5]",
                          isOverdue && "ring-2 ring-red-900/50"
                        )}
                      >
                        <div className="flex flex-col md:flex-row justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              {isReturned ? (
                                <CheckCircle className="text-green-800" size={20} />
                              ) : isOverdue ? (
                                <AlertCircle className="text-red-800 animate-pulse" size={20} />
                              ) : (
                                <Clock className="text-ink/40" size={20} />
                              )}
                              <h3 className="text-2xl font-serif">{book.title}</h3>
                            </div>
                            <p className="text-ink/60 font-serif italic mb-4">by {book.author}</p>
                            
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-8 text-sm">
                              <div className="flex items-center gap-2">
                                <Calendar size={14} className="opacity-40" />
                                <span className="opacity-60">Issued:</span>
                                <span>{format(book.issueDate.toDate(), 'MMM do, yyyy')}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Clock size={14} className="opacity-40" />
                                <span className="opacity-60">Next Action:</span>
                                <span className={cn(isOverdue && "text-red-800 font-bold")}>
                                  {format(nextAction, 'MMM do, yyyy')}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Mail size={14} className="opacity-40" />
                                <span className="opacity-60">Renewals:</span>
                                <span>{book.renewalCount} / 3</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <AlertCircle size={14} className="opacity-40" />
                                <span className="opacity-60">Final Return:</span>
                                <span>{format(book.finalReturnDate.toDate(), 'MMM do, yyyy')}</span>
                              </div>
                            </div>
                          </div>

                          {!isReturned && (
                            <div className="flex flex-row md:flex-col gap-2 justify-end">
                              {book.renewalCount < 3 ? (
                                <button 
                                  onClick={() => renewBook(book)}
                                  className="ink-button px-4 py-2 rounded text-xs flex items-center gap-2"
                                >
                                  <Feather size={14} />
                                  Renew
                                </button>
                              ) : (
                                <div className="text-xs text-red-800 font-serif italic p-2 bg-red-900/5 rounded border border-red-900/20">
                                  Final Return Required
                                </div>
                              )}
                              <button 
                                onClick={() => returnBook(book)}
                                className="px-4 py-2 border border-ink/40 rounded text-xs hover:bg-ink/5 transition-colors"
                              >
                                Confirm Return
                              </button>
                            </div>
                          )}
                        </div>

                        {!isReturned && (
                          <div className="mt-4 pt-4 border-t border-ink/10">
                            <div className="w-full bg-ink/5 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className={cn(
                                  "h-full transition-all duration-1000",
                                  isOverdue ? "bg-red-800" : "bg-gold"
                                )}
                                style={{ width: `${Math.max(0, Math.min(100, (1 - daysLeft/14) * 100))}%` }}
                              />
                            </div>
                            <p className="text-[10px] uppercase tracking-widest mt-1 opacity-40 text-right">
                              {isOverdue ? 'Overdue' : `${daysLeft} days until next action`}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="max-w-6xl mx-auto mt-20 pt-8 border-t border-parchment/10 text-center text-parchment/40 font-serif italic">
        <p>&copy; 1426 - 2026 The Scribe's Ledger. All scrolls reserved.</p>
        <p className="text-[10px] uppercase tracking-[0.2em] mt-2">Built for the Scholars of the Digital Age</p>
      </footer>
    </div>
  );
}
