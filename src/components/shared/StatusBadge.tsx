import { Badge } from '@/components/ui/badge';
import type { EventStatus, JudgeSubmissionStatus, UserRole } from '@/types/domain';

export function EventStatusBadge({ status }: { status: EventStatus }) {
  switch (status) {
    case 'DRAFT':
      return <Badge variant="secondary">DRAFT</Badge>;
    case 'ACTIVE':
      return (
        <Badge variant="success" className="gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          ACTIVE
        </Badge>
      );
    case 'CLOSED':
      return <Badge variant="warning">CLOSED</Badge>;
    case 'PUBLISHED':
      return <Badge variant="info">PUBLISHED</Badge>;
  }
}

export function JudgeSubmissionBadge({ status }: { status: JudgeSubmissionStatus }) {
  switch (status) {
    case 'NOT_STARTED':
      return <Badge variant="secondary">NOT STARTED</Badge>;
    case 'IN_PROGRESS':
      return <Badge variant="warning">IN PROGRESS</Badge>;
    case 'SUBMITTED':
      return <Badge variant="success">SUBMITTED</Badge>;
  }
}

export function RoleBadge({ role }: { role: UserRole }) {
  switch (role) {
    case 'admin':
      return <Badge variant="default">ADMIN</Badge>;
    case 'judge':
      return <Badge variant="info">JUDGE</Badge>;
    case 'pending':
      return <Badge variant="warning">PENDING</Badge>;
  }
}
