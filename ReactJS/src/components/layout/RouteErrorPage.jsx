import { useEffect, useRef } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';

const isModuleLoadError = error => /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|failed to load module script|unable to preload css|chunkloaderror|loading chunk [^ ]+ failed/i.test(error?.message || '');

export default function RouteErrorPage() {
  const error = useRouteError();
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const moduleError = isModuleLoadError(error);
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = moduleError ? 'Không tải được nội dung' : notFound ? 'Không tìm thấy trang' : 'Không thể mở trang';
  const description = moduleError
    ? 'Kết nối có thể bị gián đoạn hoặc ứng dụng vừa được cập nhật. Tải lại trang để tiếp tục.'
    : notFound ? 'Trang bạn đang tìm có thể đã được di chuyển hoặc không còn tồn tại.'
      : 'Đã xảy ra lỗi khi mở trang này. Bạn có thể tải lại hoặc trở về trang tổng quan.';

  return <main className="route-error-page" aria-labelledby="route-error-heading">
    <section className="route-error-card">
      <h1 id="route-error-heading" ref={heading} tabIndex={-1}>{title}</h1>
      <p role="alert">{description}</p>
      <div className="route-error-actions">
        <button type="button" className="route-error-reload" onClick={() => window.location.reload()}>Tải lại trang</button>
        <a href="/dashboard">Về tổng quan</a>
      </div>
    </section>
  </main>;
}
