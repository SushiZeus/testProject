import type { MouseEvent } from 'react';
import type { AppRoute } from '@/App';

interface ShipmentFileLinkProps {
  fileId: string;
  fileNumber: string;
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
  className?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
}

/** Consistent in-app link to a shipment's shared detail view. */
export function ShipmentFileLink({ fileId, fileNumber, navigate, className = '', onClick }: ShipmentFileLinkProps) {
  return (
    <button
      type="button"
      className={`cursor-pointer text-left text-blue-700 underline-offset-2 hover:text-blue-900 hover:underline focus-visible:underline ${className}`}
      aria-label={`Open shipment file ${fileNumber}`}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
        navigate('files/:id', { id: fileId });
      }}
    >
      {fileNumber}
    </button>
  );
}
