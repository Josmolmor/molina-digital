import { Separator } from '@/components/ui/separator';
import LottieLogo from '@/components/lottie-logo';
import timelineItems from '@/data/timeline';

const WorkPage = () => {
  return (
    <section className="flex flex-col gap-8">
      <h2 id="work" className="font-medium text-2xl font-serif">
        Work
      </h2>
      <Separator />
      <div className="flex flex-col gap-2 -mx-4.5">
        {timelineItems.map((item) => (
          <div
            key={item.id}
            className="relative flex gap-4 hover:bg-card active:bg-card px-4.5 pt-4 pb-4.5 rounded-2xl transition-[background-color] ease-[ease] motion-reduce:transition-none"
          >
            <div className="flex-1 flex flex-col gap-1.5">
              <div className="flex gap-2 items-center justify-between">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="after:absolute after:inset-0 after:rounded-2xl"
                >
                  <span className="leading-6.5 block">{item.title}</span>
                </a>
                <span className="text-xs text-muted-foreground tabular-nums font-mono">
                  {item.date}
                </span>
              </div>
              <div className="text-muted-foreground flex flex-col gap-1">
                {item.description}
                {item.title === 'LottieFiles' && (
                  <>
                    <Separator className="my-3 w-6" />
                    <div className="flex flex-wrap items-center">
                      <span>
                        prev. Workflow, Web, Plugins, Creator; currently
                      </span>
                      <a
                        href="https://lottie.ai/?utm_source=molina.digital&utm_medium=referral"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group inline-flex items-center gap-0.5 relative z-10 text-primary font-medium shrink-0 ml-1 mr-px"
                      >
                        <span className="rounded absolute bottom-0 left-0 h-0.5 w-[calc(100%-1.5rem)] origin-bottom-right scale-x-0 bg-primary transition-transform ease-out-quad group-hover:origin-bottom-left group-hover:scale-x-100" />
                        Lottie AI
                        {/* The link already says Lottie AI: the mark is decoration.
                            Link blue at rest; on hover the brand gradient fades in
                            and the leaf sways from its stem (leaf-sway, globals.css) */}
                        <span
                          aria-hidden
                          className="relative ml-1 flex size-4.5 shrink-0 origin-[15%_85%] group-hover:animate-[leaf-sway_700ms_cubic-bezier(0.65,0.05,0.36,1)_1] motion-reduce:animate-none"
                        >
                          <LottieLogo
                            variant="mark"
                            mono
                            className="size-full transition-opacity duration-200 ease-out group-hover:opacity-0"
                          />
                          <LottieLogo
                            variant="mark"
                            className="absolute inset-0 size-full opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100"
                          />
                        </span>
                      </a>
                      <span>.</span>
                    </div>
                  </>
                )}
                {item.recommendationLink && (
                  <>
                    <Separator className="my-3 w-6" />
                    <a
                      href={item.recommendationLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-fit group relative"
                    >
                      <span className="text-primary font-medium">
                        Recommendation Letters
                      </span>
                      <span className="rounded absolute bottom-0 left-0 h-0.5 w-full origin-bottom-right scale-x-0 bg-primary transition-transform ease-out-quad group-hover:origin-bottom-left group-hover:scale-x-100" />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default WorkPage;
