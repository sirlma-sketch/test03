import { ExternalLink } from 'lucide-react';
import { getDepthCategory, getMagnitudeRadius } from '../utils/usgs';
import {
  PLATE_KIND_ORDER,
  PLATE_SERVICE_OFFICIAL_URL,
  getPlateStyle,
} from '../utils/plates';

const DEPTH_SAMPLES: Array<number | null> = [30, 150, 400, null];

const MAGNITUDE_SAMPLES: Array<{ label: string; mag: number | null }> = [
  { label: '2.5', mag: 2.5 },
  { label: '4.5', mag: 4.5 },
  { label: '6.5', mag: 6.5 },
  { label: '8.5+', mag: 8.5 },
  { label: '값 없음', mag: null },
];

export function MapLegend() {
  return (
    <aside
      aria-label="지도 범례"
      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="space-y-5">
        <section aria-label="지진 깊이 색 범례">
          <h2 className="text-sm font-semibold text-slate-900">지진 깊이 구간 (원의 색)</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            지진이 발생한 깊이에 따른 구분이며, 위험 등급을 뜻하지 않습니다.
          </p>

          <ul className="mt-3 space-y-2">
            {DEPTH_SAMPLES.map((sampleDepth) => {
              const category = getDepthCategory(sampleDepth);
              return (
                <li key={category.label} className="flex items-center gap-3">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <circle
                      cx="9"
                      cy="9"
                      r="7"
                      fill={category.fillColor}
                      fillOpacity="0.82"
                      stroke={category.strokeColor}
                      strokeWidth="1.5"
                    />
                  </svg>
                  <span className="text-xs font-medium text-slate-800 sm:text-sm">
                    {category.label}
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
            원자료의 음수(-) 깊이는 0으로 바꾸지 않고 그대로 표시합니다. 음수 값은 기준면이나 위치 추정값과 관련될 수 있습니다.
          </p>
        </section>

        <hr className="border-slate-200" />

        <section aria-label="지진 규모 크기 범례">
          <h2 className="text-sm font-semibold text-slate-900">지진 규모 (원의 크기)</h2>

          <div className="mt-3 grid grid-cols-5 items-end gap-2">
            {MAGNITUDE_SAMPLES.map((sample) => {
              const radius = getMagnitudeRadius(sample.mag);
              const boxSize = 48;
              const center = boxSize / 2;
              return (
                <div
                  key={sample.label}
                  className="flex flex-col items-center gap-1.5 text-center"
                >
                  <svg
                    width={boxSize}
                    height={boxSize}
                    viewBox={`0 0 ${boxSize} ${boxSize}`}
                    aria-hidden="true"
                  >
                    <circle
                      cx={center}
                      cy={center}
                      r={radius}
                      fill="#cbd5e1"
                      fillOpacity="0.7"
                      stroke="#334155"
                      strokeWidth="1.5"
                    />
                  </svg>
                  <span className="font-mono-tabular text-xs font-medium text-slate-700 whitespace-nowrap">
                    {sample.label}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
            원의 크기는 시각적 비교를 위한 것이며, 실제 지진 에너지 비율이나 피해 반경을 뜻하지 않습니다.
          </p>
        </section>

        <hr className="border-slate-200" />

        <section aria-label="판 경계 선 범례">
          <h2 className="text-sm font-semibold text-slate-900">
            판 경계 종류 (선의 색과 모양)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            판 경계 표시를 켜면 아래 선 모양으로 경계 종류를 구분합니다.
          </p>

          <ul className="mt-3 space-y-2">
            {PLATE_KIND_ORDER.map((kind) => {
              const style = getPlateStyle(kind);
              return (
                <li key={kind} className="flex items-center gap-3">
                  <svg
                    width="34"
                    height="12"
                    viewBox="0 0 34 12"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <line
                      x1="1"
                      y1="6"
                      x2="33"
                      y2="6"
                      stroke={style.color}
                      strokeWidth="2.5"
                      strokeDasharray={style.dashArray}
                      strokeOpacity={style.opacity}
                    />
                  </svg>
                  <span className="text-xs font-medium text-slate-800 sm:text-sm">
                    {style.labelKo}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-600">
        <div>
          <h3 className="font-semibold text-slate-900">규모와 진도의 차이</h3>
          <p className="mt-0.5">
            규모는 지진의 크기를 나타내는 값이고, 진도는 장소에 따라 달라지는 흔들림의 정도입니다.
          </p>
        </div>

        <div>
          <h3 className="font-semibold text-slate-900">판 경계 자료 참고 사항</h3>
          <p className="mt-0.5">
            판 경계는 참고 모델입니다. 지진은 판 내부에서도 발생할 수 있으며, 이 지도는 미래 지진을 예측하지 않습니다.
          </p>
          <p className="mt-1.5 text-slate-500">
            출처:{' '}
            <a
              href={PLATE_SERVICE_OFFICIAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-700 underline underline-offset-2 hover:text-sky-900"
            >
              <span>USGS Tectonic Plate Boundaries</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>{' '}
            · 원자료: Peter Bird (2003)
          </p>
        </div>
      </div>
    </aside>
  );
}
