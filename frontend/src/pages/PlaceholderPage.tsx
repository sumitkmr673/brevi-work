import { Link } from 'react-router-dom';
import { PageHeader } from '../components/layout';
import { Badge, buttonVariants, Card } from '../components/ui';

interface PlaceholderPageProps {
  title: string;
  description: string;
  nextActionLabel?: string;
  nextActionTo?: string;
}

export function PlaceholderPage({
  title,
  description,
  nextActionLabel = 'Back to Dashboard',
  nextActionTo = '/',
}: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} />

      <Card className="border-dashed py-12 text-center">
        <Badge variant="primary">Planned feature</Badge>
        <h2 className="heading-section mt-3">{title} is not implemented yet</h2>
        <p className="mx-auto mt-2 max-w-md text-caption">{description}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link to={nextActionTo} className={buttonVariants({ variant: 'outline' })}>
            {nextActionLabel}
          </Link>
          <Link to="/tasks" className={buttonVariants({ variant: 'ghost' })}>
            Go to My Tasks
          </Link>
        </div>
      </Card>
    </div>
  );
}
