import { useEffect, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import { Spin } from 'antd';
import { useDispatch, useSelector } from 'react-redux';
import { fetchAccountThunk, fetchAppConfigThunk, logout } from './store/auth.slice';
import { registerAuthExpiredHandler } from './config/http-client';

function App() {
  const dispatch = useDispatch();
  const appLoading = useSelector((state) => state.auth.appLoading);
  const authConfigLoaded = useSelector((state) => state.auth.authConfigLoaded);
  const hasUser = useSelector((state) => Boolean(state.auth.isAuthenticated && state.auth.user));
  const accountCheckedRef = useRef(false);

  useEffect(() => {
    registerAuthExpiredHandler(() => dispatch(logout()));
    return () => registerAuthExpiredHandler(null);
  }, [dispatch]);

  useEffect(() => {
    if (!authConfigLoaded) dispatch(fetchAppConfigThunk());
  }, [dispatch, authConfigLoaded]);

  useEffect(() => {
    if (accountCheckedRef.current) return;
    accountCheckedRef.current = true;
    if (!hasUser) dispatch(fetchAccountThunk());
  }, [dispatch, hasUser]);

  if (appLoading && !hasUser) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Spin size="large" />
      </div>
    );
  }

  return <Outlet />;
}

export default App;
