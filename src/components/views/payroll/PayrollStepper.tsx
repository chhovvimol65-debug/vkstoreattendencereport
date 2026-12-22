import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PayrollStep, StepDefinition } from './payroll.logic';

interface PayrollStepperProps {
  visibleSteps: StepDefinition[];
  activeStep: PayrollStep;
  onSelectStep: (step: PayrollStep) => void;
}

export const PayrollStepper: React.FC<PayrollStepperProps> = ({
  visibleSteps,
  activeStep,
  onSelectStep,
}) => {
  return (
    <nav
      aria-label="ជំហានគណនាប្រាក់ខែ"
      className="bg-white rounded-2xl border border-slate-200 px-3 sm:px-5 py-2.5 no-print overflow-x-auto"
    >
      <ol className="flex items-center justify-between gap-2 sm:gap-3 min-w-max lg:min-w-0">
        {visibleSteps.map((step, idx) => {
          const isActive = activeStep === step.id;
          const isLast = idx === visibleSteps.length - 1;
          return (
            <React.Fragment key={step.id}>
              <li className="shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectStep(step.id)}
                  aria-current={isActive ? 'step' : undefined}
                  className={`min-h-[50px] px-3 py-2 rounded-xl text-left flex items-center gap-2.5 transition-colors duration-150 whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
                    isActive
                      ? 'bg-indigo-50/90 text-indigo-950 ring-1 ring-indigo-200'
                      : 'bg-transparent hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg font-mono text-[12px] font-bold flex items-center justify-center shrink-0 tabular-nums transition-colors ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : step.done
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200/80'
                    }`}
                  >
                    {step.done && !isActive ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      step.num
                    )}
                  </span>
                  <div className="leading-tight">
                    <div
                      className={`text-[13.5px] font-bold ${
                        isActive ? 'text-indigo-950' : 'text-slate-900'
                      }`}
                    >
                      {step.label}
                    </div>
                    <div
                      className={`text-[12px] font-mono tabular-nums mt-0.5 ${
                        isActive
                          ? 'text-indigo-700 font-semibold'
                          : step.done
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {step.sub}
                    </div>
                  </div>
                </button>
              </li>

              {!isLast && (
                <li aria-hidden="true" className="hidden md:flex flex-1 items-center min-w-[16px]">
                  <div
                    className={`h-[1.5px] w-full rounded-full transition-colors ${
                      step.done ? 'bg-emerald-300' : 'bg-slate-200'
                    }`}
                  />
                </li>
              )}
            </React.Fragment>
          );
        })}
      </ol>
    </nav>
  );
};
