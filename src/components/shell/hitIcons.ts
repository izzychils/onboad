import type { ElementType } from 'react';
import {
  BookOpen, CheckSquare, Contact, FileSignature, FileText, FolderKanban, LifeBuoy, MessageCircle, Receipt, Repeat, Table2, Target, User2, Users2,
} from 'lucide-react';
import type { HitKind } from '../../lib/search';

export const HIT_ICON: Record<HitKind, ElementType> = {
  Person: User2, Team: Users2, Task: CheckSquare, Project: FolderKanban, Goal: Target, Message: MessageCircle, Document: FileText,
  Contract: FileSignature, Customer: Contact, 'Support case': LifeBuoy, Invoice: Receipt, Transaction: Repeat, Table: Table2, Resource: BookOpen,
};
