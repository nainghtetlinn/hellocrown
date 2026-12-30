"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "cn";
import { Check, ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CandidatePhoto } from "@/components/candidate-photo";
import { Button } from "@/components/ui/button";
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PublicTitle } from "@/lib/events/service";

const MAX_DOT_INDICATORS = 10;

export function CandidatePickerDialog({
  title,
  selectedCandidateId,
  onSelect,
  onClose,
}: {
  title: PublicTitle | null;
  selectedCandidateId?: string;
  onSelect: (titleId: string, candidateId: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={title !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      {title ? (
        <CandidatePickerSheet
          key={`${title.id}-${selectedCandidateId ?? "none"}`}
          title={title}
          selectedCandidateId={selectedCandidateId}
          onSelect={(candidateId) => onSelect(title.id, candidateId)}
        />
      ) : null}
    </Dialog>
  );
}

function CandidatePickerSheet({
  title,
  selectedCandidateId,
  onSelect,
}: {
  title: PublicTitle;
  selectedCandidateId?: string;
  onSelect: (candidateId: string) => void;
}) {
  const initialIndex = selectedCandidateId
    ? Math.max(
        0,
        title.candidates.findIndex(
          (candidate) => candidate.id === selectedCandidateId,
        ),
      )
    : 0;
  const isSingle = title.candidates.length === 1;

  const [api, setApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [canScrollPrev, setCanScrollPrev] = useState(initialIndex > 0);
  const [canScrollNext, setCanScrollNext] = useState(
    initialIndex < title.candidates.length - 1,
  );

  const syncFromApi = useCallback((instance: CarouselApi) => {
    if (!instance) return;
    setActiveIndex(instance.selectedScrollSnap());
    setCanScrollPrev(instance.canScrollPrev());
    setCanScrollNext(instance.canScrollNext());
  }, []);

  useEffect(() => {
    if (!api) return;
    syncFromApi(api);
    api.on("select", syncFromApi);
    api.on("reInit", syncFromApi);
    return () => {
      api.off("select", syncFromApi);
      api.off("reInit", syncFromApi);
    };
  }, [api, syncFromApi]);

  const activeCandidate = title.candidates[activeIndex] ?? title.candidates[0];

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl border border-b-0 bg-popover pb-6 text-sm text-popover-foreground shadow-2xl duration-150 outline-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-6 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-6"
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border"
        />

        <div className="flex items-start justify-between gap-3 px-5">
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-lg font-semibold tracking-tight">
              {title.name}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              {isSingle
                ? "1 eligible candidate available"
                : "Swipe or use arrows to browse, then select"}
            </DialogDescription>
          </div>
          <DialogClose
            data-slot="dialog-close"
            render={<Button variant="ghost" size="icon-sm" />}
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogClose>
        </div>

        <div className="relative w-full">
          {!isSingle ? (
            <>
              <div
                className={cn(
                  "absolute top-[38%] left-2.5 z-10 -translate-y-1/2",
                  !canScrollPrev && "pointer-events-none",
                )}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={!canScrollPrev}
                  onClick={() => api?.scrollPrev()}
                  className={cn(
                    "rounded-full border bg-background/90 shadow-md backdrop-blur-sm transition-opacity hover:bg-background",
                    !canScrollPrev && "pointer-events-none opacity-0",
                  )}
                >
                  <ChevronLeftIcon />
                  <span className="sr-only">Previous candidate</span>
                </Button>
              </div>
              <div
                className={cn(
                  "absolute top-[38%] right-2.5 z-10 -translate-y-1/2",
                  !canScrollNext && "pointer-events-none",
                )}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={!canScrollNext}
                  onClick={() => api?.scrollNext()}
                  className={cn(
                    "rounded-full border bg-background/90 shadow-md backdrop-blur-sm transition-opacity hover:bg-background",
                    !canScrollNext && "pointer-events-none opacity-0",
                  )}
                >
                  <ChevronRightIcon />
                  <span className="sr-only">Next candidate</span>
                </Button>
              </div>
            </>
          ) : null}

          <Carousel
            setApi={setApi}
            opts={{
              loop: false,
              align: "center",
              containScroll: "trimSnaps",
              startIndex: initialIndex,
            }}
            aria-label={`${title.name} candidates`}
            className="w-full"
          >
            <CarouselContent
              className={cn("ml-0 py-1", isSingle ? "px-5" : "gap-3")}
            >
              {title.candidates.map((candidate, index) => {
                const isActive = index === activeIndex;
                const isSaved = selectedCandidateId === candidate.id;

                return (
                  <CarouselItem
                    key={candidate.id}
                    className={cn(
                      "pl-0",
                      isSingle
                        ? "basis-full"
                        : "basis-[80%] first:ml-5 last:mr-5 sm:basis-[78%]",
                    )}
                  >
                    <article
                      data-candidate-id={candidate.id}
                      data-active={isActive ? "true" : "false"}
                      onClick={() => {
                        if (!isActive) {
                          api?.scrollTo(index);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (
                          !isActive &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          api?.scrollTo(index);
                        }
                      }}
                      tabIndex={!isActive ? 0 : undefined}
                      className={cn(
                        "flex flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground transition-all duration-200",
                        isActive
                          ? "scale-100 border-primary/50 opacity-100 shadow-md"
                          : "scale-[0.95] cursor-pointer opacity-60 hover:opacity-85",
                      )}
                    >
                      <div className="relative">
                        <CandidatePhoto
                          src={candidate.photoUrl}
                          alt={`${candidate.name} (${candidate.rollNo})`}
                        />
                        {isSaved ? (
                          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                            <Check className="size-3.5" aria-hidden="true" />
                            Current pick
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-col gap-0.5 px-4 py-3.5">
                        <span className="truncate text-base font-semibold leading-snug">
                          {candidate.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {candidate.rollNo}
                        </span>
                      </div>
                    </article>
                  </CarouselItem>
                );
              })}
            </CarouselContent>
          </Carousel>
        </div>

        {!isSingle ? (
          <div className="flex items-center justify-between gap-3 px-5">
            <span
              data-slot="carousel-counter"
              className="text-xs font-medium text-muted-foreground tabular-nums"
            >
              {activeIndex + 1} / {title.candidates.length}
            </span>

            {title.candidates.length <= MAX_DOT_INDICATORS ? (
              <fieldset
                className="flex items-center gap-1.5 border-0 p-0"
                aria-label="Jump to candidate"
              >
                {title.candidates.map((candidate, index) => (
                  <button
                    key={candidate.id}
                    type="button"
                    aria-label={`Go to candidate ${index + 1}`}
                    aria-current={index === activeIndex ? "true" : undefined}
                    onClick={() => api?.scrollTo(index)}
                    className={cn(
                      "h-1.5 rounded-full transition-all",
                      index === activeIndex
                        ? "w-5 bg-primary"
                        : "w-1.5 bg-border hover:bg-muted-foreground/50",
                    )}
                  />
                ))}
              </fieldset>
            ) : null}
          </div>
        ) : null}

        <div className="px-5">
          <Button
            type="button"
            size="lg"
            className="h-11 w-full text-sm font-semibold"
            onClick={() => {
              if (activeCandidate) {
                onSelect(activeCandidate.id);
              }
            }}
          >
            Select
          </Button>
        </div>
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}
