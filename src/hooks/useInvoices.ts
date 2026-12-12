"use client";

import { useEffect } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  InvoiceDetail,
  TabType,
  InvoiceListResponse,
  PreparationStatus,
  ProcessingStage,
} from "@/types/invoice";

export interface InvoiceQueryFilters {
  tab?: TabType;
  vendor?: string;
  processingStage?: ProcessingStage;
  preparationStatus?: PreparationStatus;
  currency?: string;
  issueDateFrom?: string;
  issueDateTo?: string;
  search?: string;
  cursor?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || "Invoice data is unavailable");
    Object.assign(error, { status: response.status });
    throw error;
  }
  return body as T;
}

function invoiceListOptions(filters: InvoiceQueryFilters) {
  const params = new URLSearchParams({ limit: "25" });
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  return queryOptions({
    queryKey: ["invoices", params.toString()],
    queryFn: async ({ signal }) => {
      return readJson<InvoiceListResponse>(
        await fetch(`/api/invoices?${params}`, { cache: "no-store", signal }),
      );
    },
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: false,
  });
}

export function useInvoicesQuery(filters: InvoiceQueryFilters, enabled = true) {
  const client = useQueryClient();
  const list = useQuery({ ...invoiceListOptions(filters), enabled });
  useEffect(() => {
    void client.prefetchQuery(invoiceListOptions({ tab: "needs_review" }));
  }, [client]);
  return list;
}

export function useInvoiceDetailQuery(id: number | null, editing = false) {
  return useQuery<{ success: true; data: InvoiceDetail }>({
    queryKey: ["invoice", id],
    queryFn: async () =>
      readJson(await fetch(`/api/invoices/${id}`, { cache: "no-store" })),
    enabled: id !== null,
    refetchOnWindowFocus: !editing,
    refetchOnReconnect: !editing,
    staleTime: 0,
    retry: false,
  });
}
