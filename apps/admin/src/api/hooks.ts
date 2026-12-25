import { useMutation, useQueryClient } from "@tanstack/react-query";
import { errorText } from "@/lib/format";
import { useToast } from "@/stores/toast";

export const API = "/api/v1/admin";
export const ID = "/identity/v1";

/** Runs a change, then refreshes the lists it affects and reports the outcome. */
export function useAction<Input, Output>(
  run: (input: Input) => Promise<Output>,
  options: { refresh?: string[]; done?: string; onDone?: (output: Output) => void } = {},
) {
  const client = useQueryClient();
  const show = useToast((state) => state.show);
  return useMutation({
    mutationFn: run,
    onSuccess: async (output) => {
      if (options.done) show(options.done);
      options.onDone?.(output);
      await Promise.all((options.refresh ?? []).map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
    onError: (error) => show(errorText(error)),
  });
}
