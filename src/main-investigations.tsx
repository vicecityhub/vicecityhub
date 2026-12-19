import Layout from './components/Layout';
import Investigations from './pages/Investigations';
import { mountPage } from './lib/mountPage';
import './index.css';

mountPage(import.meta.url, () => (
  <Layout activePage="investigations">
    <Investigations />
  </Layout>
));
