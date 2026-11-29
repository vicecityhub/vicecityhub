import Layout from './components/Layout';
import Guides from './pages/Guides';
import { mountPage } from './lib/mountPage';
import './index.css';

mountPage(import.meta.url, () => (
  <Layout activePage="guides">
    <Guides />
  </Layout>
));
